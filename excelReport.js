const ExcelJS = require('exceljs');

async function generateExcelReport(activities, stream) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Activités Système');

  // Define column headers
  worksheet.columns = [
    { header: 'ID Activité', key: 'id', width: 38 },
    { header: 'Date / Heure', key: 'timestamp', width: 25 },
    { header: 'Utilisateur', key: 'username', width: 18 },
    { header: 'Module', key: 'module', width: 18 },
    { header: 'ID Dossier', key: 'record_id', width: 38 },
    { header: 'Action', key: 'action', width: 15 },
    { header: 'Détails / Message', key: 'details', width: 60 }
  ];

  // Style header row
  const headerRow = worksheet.getRow(1);
  headerRow.height = 25;
  headerRow.eachCell((cell) => {
    cell.font = {
      name: 'Segoe UI',
      bold: true,
      color: { argb: 'FFFFFFFF' },
      size: 11
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1A365D' } // Dark blue
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'left',
      wrapText: false
    };
  });

  // Populate data
  activities.forEach((act) => {
    // Format timestamp nicely
    let formattedDate = act.timestamp;
    try {
      const d = new Date(act.timestamp);
      if (!isNaN(d)) {
        formattedDate = d.toLocaleString('fr-FR');
      }
    } catch (_) {}

    const row = worksheet.addRow({
      id: act.id,
      timestamp: formattedDate,
      username: act.username || 'System',
      module: act.module || '',
      record_id: act.record_id || '',
      action: act.action || '',
      details: act.details || ''
    });

    // Alternating background colors
    // Optional: Color code action text (success green / failed red)
    const actionCell = row.getCell('action');
    if (act.action === 'sync_success' || act.action === 'success') {
      actionCell.font = { color: { argb: 'FF2F855A' }, bold: true };
    } else if (act.action === 'sync_failed' || act.action === 'failed') {
      actionCell.font = { color: { argb: 'FFC53030' }, bold: true };
    }
  });

  // Write workbook to stream
  await workbook.xlsx.write(stream);
}

module.exports = {
  generateExcelReport,
};
