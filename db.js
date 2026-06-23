const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.resolve(__dirname, 'system_database.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening backend database:', err.message);
  } else {
    console.log('Connected to backend SQLite database.');
  }
});

// Helper for running queries in async/await fashion
const dbRun = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
};

const dbAll = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

const dbGet = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

async function initDb() {
  // Create tables
  await dbRun(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE,
      password TEXT,
      name TEXT,
      role TEXT
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS naming_rules (
      module TEXT PRIMARY KEY,
      prefix TEXT,
      template TEXT
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS activities (
      id TEXT PRIMARY KEY,
      timestamp TEXT,
      username TEXT,
      module TEXT,
      record_id TEXT,
      action TEXT,
      details TEXT
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS ftp_settings (
      id INTEGER PRIMARY KEY,
      company_name TEXT,
      protocol TEXT,
      host TEXT,
      port INTEGER,
      username TEXT,
      password TEXT,
      remote_path TEXT
    )
  `);

  await dbRun(`
    CREATE TABLE IF NOT EXISTS form_configs (
      module TEXT PRIMARY KEY,
      config_json TEXT
    )
  `);

  // Seed default users
  const adminExists = await dbGet('SELECT * FROM users WHERE username = ?', ['admin']);
  if (!adminExists) {
    const adminHash = await bcrypt.hash('admin123', 10);
    await dbRun(
      'INSERT INTO users (id, username, password, name, role) VALUES (?, ?, ?, ?, ?)',
      ['admin-uuid-1111', 'admin', adminHash, 'Administrateur', 'admin']
    );
    console.log('Seeded admin user.');
  }

  const agentExists = await dbGet('SELECT * FROM users WHERE username = ?', ['agent']);
  if (!agentExists) {
    const agentHash = await bcrypt.hash('agent123', 10);
    await dbRun(
      'INSERT INTO users (id, username, password, name, role) VALUES (?, ?, ?, ?, ?)',
      ['agent-uuid-2222', 'agent', agentHash, 'Agent de terrain', 'agent']
    );
    console.log('Seeded agent user.');
  }

  // Seed default naming rules
  const rules = [
    { module: 'sinistre_declaration', prefix: 'SPi', template: '{prefix}{immatriculation}{annee}{numSinistre}{increment}.jpg' },
    { module: 'sinistre_photo', prefix: 'SPh', template: '{prefix}{immatriculation}{annee}{numSinistre}{increment}.jpg' },
    { module: 'production_declaration', prefix: 'PPi', template: '{prefix}{immatriculation}{annee}{intermediaire}{numPolice}{increment}.jpg' },
    { module: 'production_photo', prefix: 'PPh', template: '{prefix}{immatriculation}{annee}{intermediaire}{numPolice}{increment}.jpg' },
    { module: 'cheque_reception', prefix: 'CPi', template: '{prefix}{numChronoCheque}{annee}{natureCheque}{banque}{increment}.jpg' },
    { module: 'cheque_photo', prefix: 'CPh', template: '{prefix}{numChronoCheque}{annee}{natureCheque}{banque}{increment}.jpg' },
  ];

  for (const r of rules) {
    await dbRun(
      'INSERT OR IGNORE INTO naming_rules (module, prefix, template) VALUES (?, ?, ?)',
      [r.module, r.prefix, r.template]
    );
  }

  // Seed default FTP settings
  const ftpExists = await dbGet('SELECT * FROM ftp_settings WHERE id = 1');
  if (!ftpExists) {
    await dbRun(
      'INSERT INTO ftp_settings (id, company_name, protocol, host, port, username, password, remote_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        1,
        'AWA Photo',
        'FTP',
        'ftp.comstratmedia.com',
        21,
        'sazphoto@comstratmedia.com',
        'Godlion12@',
        '/saz_photo',
      ]
    );
    console.log('Seeded FTP settings.');
  }

  // Seed default form configurations
  const sinistreFormExists = await dbGet('SELECT * FROM form_configs WHERE module = ?', ['sinistre']);
  if (!sinistreFormExists) {
    const defaultConfig = {
      'Pièce de déclaration': [
        'Constat amiable',
        'Attestation d’assurance',
        'Visite technique recto',
        'Visite technique verso',
        'Carte grise',
        'Déclaration de sinistre recto',
        'Déclaration de sinistre verso',
        'Autres pièces de déclaration'
      ],
      'Photo du véhicule': [
        'Photo de face',
        'Photo de profil droit',
        'Photo de profil gauche',
        'Photo arrière',
        'Photo pare-brise avant',
        'Photo pare-brise arrière',
        'Photo vitre portière',
        'Photo rétroviseur gauche',
        'Photo rétroviseur droit',
        'Autres photos'
      ]
    };
    await dbRun(
      'INSERT INTO form_configs (module, config_json) VALUES (?, ?)',
      ['sinistre', JSON.stringify(defaultConfig)]
    );
    console.log('Seeded default sinistre form config.');
  }

  const productionFormExists = await dbGet('SELECT * FROM form_configs WHERE module = ?', ['production']);
  if (!productionFormExists) {
    const defaultConfig = {
      'Pièce de déclaration': [
        'Carte grise',
        'Attestation d’assurance',
        'Visite technique recto',
        'Visite technique verso',
        'Fiche de vérification de risque',
        'Fiche de déclaration de risque'
      ],
      'Photo du véhicule': [
        'Photo de face',
        'Photo de profil droit',
        'Photo de profil gauche',
        'Photo arrière',
        'Photo pare-brise avant',
        'Photo pare-brise arrière',
        'Photo vitre portière',
        'Photo rétroviseur gauche',
        'Photo rétroviseur droit',
        'Autres photos'
      ]
    };
    await dbRun(
      'INSERT INTO form_configs (module, config_json) VALUES (?, ?)',
      ['production', JSON.stringify(defaultConfig)]
    );
    console.log('Seeded default production form config.');
  }

  const chequeFormExists = await dbGet('SELECT * FROM form_configs WHERE module = ?', ['cheque']);
  if (!chequeFormExists) {
    const defaultConfig = {
      'Pièce de réception': [
        'Carte d’identité',
        'Passeport'
      ],
      'Photo du chèque': [
        'Photo du chèque'
      ]
    };
    await dbRun(
      'INSERT INTO form_configs (module, config_json) VALUES (?, ?)',
      ['cheque', JSON.stringify(defaultConfig)]
    );
    console.log('Seeded default cheque form config.');
  }
}

module.exports = {
  db,
  dbRun,
  dbAll,
  dbGet,
  initDb,
};
