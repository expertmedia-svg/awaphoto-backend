const ftp = require('basic-ftp');
const Client = require('ssh2-sftp-client');
const fs = require('fs');

async function testFtpConnection(settings) {
  if (settings.protocol === 'SFTP') {
    const sftp = new Client();
    try {
      await sftp.connect({
        host: settings.host,
        port: settings.port || 22,
        username: settings.username,
        password: settings.password,
        readyTimeout: 10000,
      });
      return true;
    } catch (err) {
      console.error('SFTP connection test failed:', err.message);
      return false;
    } finally {
      await sftp.end().catch(() => {});
    }
  } else {
    const client = new ftp.Client();
    client.ftp.verbose = false;
    try {
      await client.access({
        host: settings.host,
        port: settings.port || 21,
        user: settings.username,
        password: settings.password,
        secure: false,
        timeout: 10000,
      });
      return true;
    } catch (err) {
      console.error('FTP connection test failed:', err.message);
      return false;
    } finally {
      client.close();
    }
  }
}

async function uploadFileToFtp(settings, localFilePath, remoteDir, remoteFileName) {
  if (!fs.existsSync(localFilePath)) {
    throw new Error(`Local file not found: ${localFilePath}`);
  }

  // Prepend root path if configured
  const root = settings.remote_path || '';
  const finalRemoteDir = `${root}/${remoteDir}`.replace(/\/+/g, '/');

  if (settings.protocol === 'SFTP') {
    const sftp = new Client();
    try {
      await sftp.connect({
        host: settings.host,
        port: settings.port || 22,
        username: settings.username,
        password: settings.password,
        readyTimeout: 15000,
      });

      // Ensure directory exists recursively
      await sftp.mkdir(finalRemoteDir, true);
      
      const remotePath = `${finalRemoteDir}/${remoteFileName}`.replace(/\/+/g, '/');
      await sftp.put(localFilePath, remotePath);
      console.log(`SFTP: Uploaded ${localFilePath} to ${remotePath}`);
    } finally {
      await sftp.end().catch(() => {});
    }
  } else {
    const client = new ftp.Client();
    client.ftp.verbose = false;
    try {
      await client.access({
        host: settings.host,
        port: settings.port || 21,
        user: settings.username,
        password: settings.password,
        secure: false,
        timeout: 15000,
      });

      // Ensure directory exists recursively
      await client.ensureDir(finalRemoteDir);
      
      await client.uploadFrom(localFilePath, remoteFileName);
      console.log(`FTP: Uploaded ${localFilePath} to ${finalRemoteDir}/${remoteFileName}`);
    } finally {
      client.close();
    }
  }
}

module.exports = {
  testFtpConnection,
  uploadFileToFtp,
};
