const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const HOST = 'localhost';

function post(urlPath, data, token = null) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(data);
    const options = {
      hostname: HOST,
      port: PORT,
      path: urlPath,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try {
          resolve({ statusCode: res.statusCode, body: JSON.parse(body) });
        } catch (_) {
          resolve({ statusCode: res.statusCode, body });
        }
      });
    });

    req.on('error', (e) => reject(e));
    req.write(postData);
    req.end();
  });
}

function get(urlPath, token = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: HOST,
      port: PORT,
      path: urlPath,
      method: 'GET',
      headers: {},
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try {
          resolve({ statusCode: res.statusCode, body: JSON.parse(body) });
        } catch (_) {
          resolve({ statusCode: res.statusCode, body });
        }
      });
    });

    req.on('error', (e) => reject(e));
    req.end();
  });
}

async function runTests() {
  console.log('--- STARTING BACKEND API VERIFICATION TESTS ---');
  try {
    // 1. Test Login API
    console.log('\n[1/5] Testing Auth Login API...');
    const authRes = await post('/api/auth/login', { username: 'admin', password: 'admin123' });
    if (authRes.statusCode !== 200 || !authRes.body.token) {
      throw new Error(`Auth Login failed: Code ${authRes.statusCode}, ${JSON.stringify(authRes.body)}`);
    }
    const token = authRes.body.token;
    console.log('✔ Auth Login succeeded. Token received.');

    // 2. Test Get Naming Rules
    console.log('\n[2/5] Testing Naming Rules API...');
    const rulesRes = await get('/api/naming-rules', token);
    if (rulesRes.statusCode !== 200 || !Array.isArray(rulesRes.body)) {
      throw new Error(`Naming Rules query failed: Code ${rulesRes.statusCode}`);
    }
    console.log(`✔ Naming Rules queried successfully. Found ${rulesRes.body.length} rules.`);

    // 3. Test Get FTP settings
    console.log('\n[3/5] Testing FTP settings API...');
    const ftpRes = await get('/api/settings/ftp', token);
    if (ftpRes.statusCode !== 200) {
      throw new Error(`FTP Settings query failed: Code ${ftpRes.statusCode}`);
    }
    console.log(`✔ FTP settings query succeeded. Host: ${ftpRes.body.host}`);

    // 4. Test Activities query
    console.log('\n[4/5] Testing Activities query API...');
    const actRes = await get('/api/activities', token);
    if (actRes.statusCode !== 200 || !Array.isArray(actRes.body)) {
      throw new Error(`Activities list query failed: Code ${actRes.statusCode}`);
    }
    console.log(`✔ Activities query succeeded. Total entries: ${actRes.body.length}`);

    // 5. Test Reports generation endpoints (verify response codes)
    console.log('\n[5/5] Testing Report PDF/Excel downloads headers...');
    const pdfRes = await get('/api/activities/report/pdf', token);
    if (pdfRes.statusCode !== 200) {
      throw new Error(`PDF report download header test failed: Code ${pdfRes.statusCode}`);
    }
    console.log('✔ PDF report generation API is healthy.');

    const excelRes = await get('/api/activities/report/excel', token);
    if (excelRes.statusCode !== 200) {
      throw new Error(`Excel report download header test failed: Code ${excelRes.statusCode}`);
    }
    console.log('✔ Excel report generation API is healthy.');

    console.log('\n=============================================');
    console.log('🎉 ALL BACKEND API TESTS COMPLETED SUCCESSFULLY! 🎉');
    console.log('=============================================');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ API VERIFICATION TEST FAILED:', err.message);
    process.exit(1);
  }
}

// Wait a bit to ensure server is listening if launched simultaneously
setTimeout(runTests, 1000);
