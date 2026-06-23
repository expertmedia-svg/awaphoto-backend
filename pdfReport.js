const PDFDocument = require('pdfkit');

function generatePdfReport(activities, stream) {
  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  doc.pipe(stream);

  // Colors
  const primaryColor = '#1A365D'; // Deep Blue
  const secondaryColor = '#718096'; // Muted Gray
  const successColor = '#2F855A'; // Forest Green
  const errorColor = '#C53030'; // Crimson Red
  const tableHeaderColor = '#2B6CB0'; // Slate Blue
  const textDarkColor = '#2D3748';

  // 1. Header Section
  doc.fillColor(primaryColor)
     .fontSize(22)
     .text('AWA PHOTO SYSTEM', 50, 50, { bold: true })
     .fontSize(10)
     .fillColor(secondaryColor)
     .text('Rapport Global d\'Activités du Système - © SANLAMALLIANZ BURKINA. Tous droits réservés.', 50, 75)
     .text(`Généré le : ${new Date().toLocaleString('fr-FR')}`, 50, 90)
     .moveDown(2);

  // Draw horizontal rule
  doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(50, 110).lineTo(545, 110).stroke();

  // 2. Summary Cards
  const totalLogs = activities.length;
  const totalLogins = activities.filter(a => a.action === 'login').length;
  const totalSyncs = activities.filter(a => a.action.startsWith('sync_')).length;
  const failedSyncs = activities.filter(a => a.action === 'sync_failed' || a.action === 'failed').length;
  const successSyncs = activities.filter(a => a.action === 'sync_success' || a.action === 'success').length;

  // Draw summary block
  doc.fontSize(12).fillColor(textDarkColor).text('Résumé Statistique', 50, 130, { underline: true });
  
  doc.fontSize(10)
     .fillColor(textDarkColor)
     .text(`Total Activités : ${totalLogs}`, 60, 150)
     .text(`Connexions Utilisateurs : ${totalLogins}`, 60, 165)
     .text(`Synchronisations : ${totalSyncs} (${successSyncs} Succès, ${failedSyncs} Échecs)`, 60, 180);

  doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(50, 205).lineTo(545, 205).stroke();

  // 3. Table Header
  const tableTop = 220;
  const colWidths = {
    date: 110,
    user: 70,
    module: 85,
    action: 85,
    details: 145
  };
  const colPositions = {
    date: 50,
    user: 50 + colWidths.date,
    module: 50 + colWidths.date + colWidths.user,
    action: 50 + colWidths.date + colWidths.user + colWidths.module,
    details: 50 + colWidths.date + colWidths.user + colWidths.module + colWidths.action
  };

  // Draw Header Background
  doc.rect(50, tableTop, 495, 20).fill(tableHeaderColor);
  
  // Header text
  doc.fillColor('#FFFFFF')
     .fontSize(9)
     .text('Date', colPositions.date + 5, tableTop + 6)
     .text('Utilisateur', colPositions.user + 5, tableTop + 6)
     .text('Module', colPositions.module + 5, tableTop + 6)
     .text('Action', colPositions.action + 5, tableTop + 6)
     .text('Détails', colPositions.details + 5, tableTop + 6);

  let currentY = tableTop + 20;

  // 4. Data Rows
  doc.fillColor(textDarkColor);
  for (let i = 0; i < activities.length; i++) {
    const act = activities[i];

    // Check if we need a new page
    if (currentY > 730) {
      doc.addPage();
      currentY = 50;
      
      // Draw Table Header on new page
      doc.rect(50, currentY, 495, 20).fill(tableHeaderColor);
      doc.fillColor('#FFFFFF')
         .fontSize(9)
         .text('Date', colPositions.date + 5, currentY + 6)
         .text('Utilisateur', colPositions.user + 5, currentY + 6)
         .text('Module', colPositions.module + 5, currentY + 6)
         .text('Action', colPositions.action + 5, currentY + 6)
         .text('Détails', colPositions.details + 5, currentY + 6);
      
      currentY += 20;
      doc.fillColor(textDarkColor);
    }

    // Format Date
    let dateStr = act.timestamp;
    try {
      const parsedDate = new Date(act.timestamp);
      if (!isNaN(parsedDate)) {
        dateStr = parsedDate.toLocaleString('fr-FR');
      }
    } catch (_) {}

    // Alternating Row Background
    if (i % 2 === 1) {
      doc.rect(50, currentY, 495, 20).fill('#F7FAFC');
      doc.fillColor(textDarkColor);
    }

    // Color code success/failure actions
    let actionColor = textDarkColor;
    if (act.action === 'sync_success' || act.action === 'success') actionColor = successColor;
    else if (act.action === 'sync_failed' || act.action === 'failed') actionColor = errorColor;

    doc.fontSize(8)
       .text(dateStr, colPositions.date + 5, currentY + 6, { width: colWidths.date - 10, height: 12, ellipsis: true })
       .text(act.username || 'System', colPositions.user + 5, currentY + 6, { width: colWidths.user - 10, height: 12, ellipsis: true })
       .text(act.module || '', colPositions.module + 5, currentY + 6, { width: colWidths.module - 10, height: 12, ellipsis: true });

    // Print action with its specific color
    doc.fillColor(actionColor)
       .text(act.action || '', colPositions.action + 5, currentY + 6, { width: colWidths.action - 10, height: 12, ellipsis: true });

    // Print details back in default color
    doc.fillColor(textDarkColor)
       .text(act.details || '', colPositions.details + 5, currentY + 6, { width: colWidths.details - 10, height: 12, ellipsis: true });

    // Draw horizontal grid line
    doc.strokeColor('#E2E8F0').lineWidth(0.5).moveTo(50, currentY + 20).lineTo(545, currentY + 20).stroke();

    currentY += 20;
  }

  // Finalize PDF
  doc.end();
}

module.exports = {
  generatePdfReport,
};
