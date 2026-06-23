const express = require('express');
const cors = require('cors');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const { initDb, dbRun, dbAll, dbGet } = require('./db');
const { formatFilename } = require('./namer');
const { testFtpConnection, uploadFileToFtp } = require('./ftp');
const { generatePdfReport } = require('./pdfReport');
const { generateExcelReport } = require('./excelReport');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'saz_photo_secret_key_2026';

app.use(cors());
app.use(express.json());

// Set up upload directories
const uploadDir = path.join(__dirname, 'temp_uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer storage
const upload = multer({ dest: uploadDir });

// JWT Authentication Middleware
const authenticateToken = (req, res, next) => {
  let token = null;
  const authHeader = req.headers['authorization'];
  
  if (authHeader) {
    token = authHeader.split(' ')[1];
  } else if (req.query && req.query.authorization) {
    // Support query parameter fallback (used by download links in the frontend)
    const queryAuth = req.query.authorization;
    token = queryAuth.split(' ')[1] || queryAuth;
  } else if (req.query && req.query.token) {
    token = req.query.token;
  }

  try {
    const logMsg = `[${new Date().toISOString()}] path=${req.path} authHeader=${authHeader ? 'present' : 'absent'} query=${JSON.stringify(req.query)} token=${token ? 'resolved' : 'null'}\n`;
    fs.appendFileSync(path.join(__dirname, 'debug.log'), logMsg);
  } catch (err) {
    console.error('Failed to write debug log:', err.message);
  }

  console.log('AUTHENTICATE_TOKEN: path =', req.path, 'authHeader =', authHeader, 'query =', req.query, 'extractedToken =', token);

  if (!token) {
    return res.status(401).json({ error: 'Token manquant' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      console.log('AUTHENTICATE_TOKEN: jwt verify failed =', err.message);
      return res.status(403).json({ error: 'Token invalide ou expiré' });
    }
    req.user = user;
    next();
  });
};

// Admin role check middleware
const requireAdmin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(403).json({ error: 'Accès réservé aux administrateurs' });
  }
};

// Log activity helper
async function logActivity(username, module, recordId, action, details) {
  try {
    const id = uuidv4();
    const timestamp = new Date().toISOString();
    await dbRun(
      'INSERT INTO activities (id, timestamp, username, module, record_id, action, details) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, timestamp, username, module, recordId, action, details]
    );
    console.log(`Activity logged: [${action}] by [${username}] on [${module}]`);
  } catch (err) {
    console.error('Failed to log activity:', err.message);
  }
}

// -------------------------------------------------------------
// ROUTES
// -------------------------------------------------------------

// Initialize DB on start
initDb().then(() => {
  console.log('Database initialized successfully.');
}).catch((err) => {
  console.error('Database initialization failed:', err);
});

// Health Check
app.get(['/health', '/api/health'], (req, res) => {
  res.json({ status: 'UP', timestamp: new Date().toISOString() });
});

// Form Configurations API
app.get('/api/form-configs', async (req, res) => {
  try {
    const rows = await dbAll('SELECT * FROM form_configs');
    const configs = {};
    rows.forEach(r => {
      try {
        configs[r.module] = JSON.parse(r.config_json);
      } catch (e) {
        configs[r.module] = {};
      }
    });
    res.json(configs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/form-configs/:module', authenticateToken, requireAdmin, async (req, res) => {
  const { module } = req.params;
  const { config } = req.body;
  if (!config) {
    return res.status(400).json({ error: 'Configuration manquante' });
  }
  try {
    await dbRun(
      'INSERT OR REPLACE INTO form_configs (module, config_json) VALUES (?, ?)',
      [module, JSON.stringify(config)]
    );
    await logActivity(
      req.user.username,
      'form_configs',
      module,
      'update_form_config',
      `Mise à jour de la configuration du formulaire ${module}`
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Authentication
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Identifiant et mot de passe requis' });
  }

  try {
    const user = await dbGet('SELECT * FROM users WHERE username = ?', [username]);
    if (!user) {
      return res.status(400).json({ error: 'Identifiant ou mot de passe incorrect' });
    }

    const validPass = await bcrypt.compare(password, user.password);
    if (!validPass) {
      return res.status(400).json({ error: 'Identifiant ou mot de passe incorrect' });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role, name: user.name },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    await logActivity(user.username, 'auth', user.id, 'login', 'Connexion réussie');

    res.json({
      token,
      user: {
        username: user.username,
        name: user.name,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Erreur interne du serveur' });
  }
});

// Users Management (Admin only)
app.get('/api/users', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const users = await dbAll('SELECT id, username, name, role FROM users');
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users', authenticateToken, requireAdmin, async (req, res) => {
  const { username, password, name, role } = req.body;
  if (!username || !password || !name || !role) {
    return res.status(400).json({ error: 'Champs manquants' });
  }

  try {
    const existingUser = await dbGet('SELECT * FROM users WHERE username = ?', [username]);
    if (existingUser) {
      return res.status(400).json({ error: 'Cet identifiant existe déjà' });
    }

    const id = uuidv4();
    const hashedPassword = await bcrypt.hash(password, 10);
    await dbRun(
      'INSERT INTO users (id, username, password, name, role) VALUES (?, ?, ?, ?, ?)',
      [id, username, hashedPassword, name, role]
    );

    await logActivity(req.user.username, 'users', id, 'create_user', `Création de l'utilisateur ${username} (${role})`);
    res.status(201).json({ id, username, name, role });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/users/:id', authenticateToken, requireAdmin, async (req, res) => {
  const { name, role, password } = req.body;
  const userId = req.params.id;

  try {
    const user = await dbGet('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    let query = 'UPDATE users SET name = ?, role = ?';
    let params = [name || user.name, role || user.role];

    if (password) {
      const hashedPassword = await bcrypt.hash(password, 10);
      query += ', password = ?';
      params.push(hashedPassword);
    }

    query += ' WHERE id = ?';
    params.push(userId);

    await dbRun(query, params);
    await logActivity(req.user.username, 'users', userId, 'update_user', `Mise à jour de l'utilisateur ${user.username}`);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/users/:id', authenticateToken, requireAdmin, async (req, res) => {
  const userId = req.params.id;
  try {
    const user = await dbGet('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    if (user.username === 'admin') {
      return res.status(400).json({ error: 'Impossible de supprimer l\'administrateur par défaut' });
    }

    await dbRun('DELETE FROM users WHERE id = ?', [userId]);
    await logActivity(req.user.username, 'users', userId, 'delete_user', `Suppression de l'utilisateur ${user.username}`);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Naming Rules
app.get('/api/naming-rules', authenticateToken, async (req, res) => {
  try {
    const rules = await dbAll('SELECT * FROM naming_rules');
    res.json(rules);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/naming-rules', authenticateToken, requireAdmin, async (req, res) => {
  const { rules } = req.body; // Expecting array of { module, prefix, template }
  if (!rules || !Array.isArray(rules)) {
    return res.status(400).json({ error: 'Données invalides' });
  }

  try {
    for (const r of rules) {
      await dbRun(
        'INSERT OR REPLACE INTO naming_rules (module, prefix, template) VALUES (?, ?, ?)',
        [r.module, r.prefix, r.template]
      );
    }
    await logActivity(req.user.username, 'naming_rules', 'all', 'update_rules', 'Mise à jour des règles de nommage');
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// FTP Settings (Admin only)
app.get('/api/settings/ftp', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const settings = await dbGet('SELECT * FROM ftp_settings WHERE id = 1');
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/settings/ftp', authenticateToken, requireAdmin, async (req, res) => {
  const { company_name, protocol, host, port, username, password, remote_path } = req.body;
  try {
    const existing = await dbGet('SELECT * FROM ftp_settings WHERE id = 1');
    const finalPassword = password || existing.password;

    await dbRun(
      'UPDATE ftp_settings SET company_name = ?, protocol = ?, host = ?, port = ?, username = ?, password = ?, remote_path = ? WHERE id = 1',
      [company_name, protocol, host, port, username, finalPassword, remote_path]
    );

    await logActivity(req.user.username, 'settings', '1', 'update_ftp', 'Mise à jour des paramètres FTP/SFTP');
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Test Connection
app.post('/api/settings/ftp/test', authenticateToken, requireAdmin, async (req, res) => {
  const settings = req.body;
  try {
    const connected = await testFtpConnection(settings);
    res.json({ success: connected });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Activities Logs
app.get('/api/activities', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const list = await dbAll('SELECT * FROM activities ORDER BY timestamp DESC');
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reports Generation
app.get('/api/activities/report/pdf', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const list = await dbAll('SELECT * FROM activities ORDER BY timestamp DESC');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename=activity-report.pdf');
    generatePdfReport(list, res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/activities/report/excel', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const list = await dbAll('SELECT * FROM activities ORDER BY timestamp DESC');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=activity-report.xlsx');
    await generateExcelReport(list, res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// SYNC API GATEWAY (Called by Mobile Client)
// -------------------------------------------------------------

// Dynamic handler for record upload
async function handleRecordSync(req, res, moduleName) {
  // Parse metadata
  const metadataStr = req.body.metadata;
  if (!metadataStr) {
    return res.status(400).json({ error: 'Métadonnées manquantes' });
  }

  const record = JSON.parse(metadataStr);
  const files = req.files || [];
  const username = req.user.username;

  console.log(`Received ${moduleName} sync request from ${username} (Record ID: ${record.id})`);

  try {
    // Get FTP configuration
    const ftpConfig = await dbGet('SELECT * FROM ftp_settings WHERE id = 1');
    if (!ftpConfig) {
      throw new Error('Paramètres FTP introuvables.');
    }

    // Get naming rules
    const activeRules = await dbAll('SELECT * FROM naming_rules');
    const getRule = (modKey) => activeRules.find((r) => r.module === modKey);

    const uploadedLocalFiles = [];
    const photoMapping = [];

    // Process and Rename each file
    for (const p of record.photos) {
      // Find the file in request
      const fileFieldKey = `file_${p.id}`;
      const fileInfo = files.find((f) => f.fieldname === fileFieldKey);

      if (!fileInfo) {
        throw new Error(`Fichier pour la photo ${p.id} introuvable dans la requête.`);
      }

      // Determine rule key
      let ruleKey = '';
      if (moduleName === 'sinistre') {
        ruleKey = p.docType === 'Pièce de déclaration' ? 'sinistre_declaration' : 'sinistre_photo';
      } else if (moduleName === 'production') {
        ruleKey = p.docType === 'Pièce de déclaration' ? 'production_declaration' : 'production_photo';
      } else if (moduleName === 'cheque') {
        ruleKey = p.docType === 'Pièce de réception' ? 'cheque_reception' : 'cheque_photo';
      }

      const rule = getRule(ruleKey);
      if (!rule) {
        throw new Error(`Règle de nommage non configurée pour ${ruleKey}`);
      }

      // Determine increment
      const typePhotos = record.photos.filter((ph) => ph.docType === p.docType);
      const increment = typePhotos.indexOf(p) + 1;

      // Parameters for formatting
      const params = {
        immatriculation: record.immatriculation || '',
        annee: record.annee || '',
        numSinistre: record.num_sinistre || '',
        numPolice: record.num_police || '',
        intermediaire: record.intermediaire || '',
        numChronoCheque: record.num_chrono_cheque || '',
        natureCheque: record.nature_cheque || '',
        banque: record.banque || '',
        increment,
      };

      const finalName = formatFilename(rule.prefix, rule.template, params);

      // Path setup
      const originalLocalPath = fileInfo.path;
      const renamedLocalPath = path.join(uploadDir, finalName);
      
      // Rename file on local filesystem
      fs.renameSync(originalLocalPath, renamedLocalPath);
      uploadedLocalFiles.push(renamedLocalPath);

      photoMapping.push({
        id: p.id,
        originalName: p.remoteName,
        renamedName: finalName,
        localPath: renamedLocalPath,
      });
    }

    // Prepare JSON metadata to upload as well
    const updatedRecord = { ...record };
    // Update photos remote names to the newly generated names
    updatedRecord.photos = record.photos.map((p) => {
      const match = photoMapping.find((m) => m.id === p.id);
      return {
        ...p,
        remoteName: match ? match.renamedName : p.remoteName,
      };
    });

    const tempJsonPath = path.join(uploadDir, `${moduleName}_${record.id}.json`);
    fs.writeFileSync(tempJsonPath, JSON.stringify(updatedRecord, null, 2));
    uploadedLocalFiles.push(tempJsonPath);

    // FTP Destination Directory
    const destRemoteDir = `${moduleName}s`; // e.g. sinistres, productions, cheques

    // 1. Upload files to FTP
    for (const mapping of photoMapping) {
      await uploadFileToFtp(ftpConfig, mapping.localPath, destRemoteDir, mapping.renamedName);
      await logActivity(
        username,
        `${moduleName}s`,
        record.id,
        'file_uploaded',
        `Fichier ${mapping.renamedName} envoyé vers FTP/SFTP`
      );
    }

    // 2. Upload JSON metadata file
    const jsonFileName = `${moduleName}_${record.id}.json`;
    await uploadFileToFtp(ftpConfig, tempJsonPath, destRemoteDir, jsonFileName);

    // 3. Cleanup local files
    for (const filePath of uploadedLocalFiles) {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    // 4. Log final activity
    const recordIdentifier = record.num_sinistre || record.num_police || record.num_chrono_cheque || record.id;
    await logActivity(
      username,
      `${moduleName}s`,
      record.id,
      'sync_success',
      `Synchronisation réussie pour ${moduleName} ${recordIdentifier}`
    );

    res.json({ success: true });
  } catch (err) {
    console.error(`Sync error on ${moduleName}:`, err.message);
    await logActivity(
      username,
      `${moduleName}s`,
      record.id,
      'sync_failed',
      `Échec synchronisation: ${err.message}`
    );
    res.status(500).json({ error: `Échec de transfert FTP: ${err.message}` });
  }
}

// Client synchronization endpoints
app.post('/api/sync/sinistre', authenticateToken, upload.any(), async (req, res) => {
  await handleRecordSync(req, res, 'sinistre');
});

app.post('/api/sync/production', authenticateToken, upload.any(), async (req, res) => {
  await handleRecordSync(req, res, 'production');
});

app.post('/api/sync/cheque', authenticateToken, upload.any(), async (req, res) => {
  await handleRecordSync(req, res, 'cheque');
});

// Logs synchronization
app.post('/api/sync/log', authenticateToken, async (req, res) => {
  const { logs } = req.body;
  if (!logs || !Array.isArray(logs)) {
    return res.status(400).json({ error: 'Format de logs invalide' });
  }

  const username = req.user.username;
  try {
    for (const logLine of logs) {
      // Create activity record for log messages
      await logActivity(username, 'logs', 'sync', 'client_log', logLine);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Start listening
app.listen(PORT, () => {
  console.log(`Backend server is running on http://localhost:${PORT}`);
});
