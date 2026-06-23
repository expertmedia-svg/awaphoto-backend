function cleanString(val) {
  if (!val) return '';
  // basic character replacement matching Flutter FileNamer
  let str = val.toString()
    .replace(/[éèêë]/g, 'e')
    .replace(/[àâä]/g, 'a')
    .replace(/[ùûü]/g, 'u')
    .replace(/[îï]/g, 'i')
    .replace(/[ôö]/g, 'o')
    .replace(/[ç]/g, 'c');
  // Remove non-alphanumeric characters, except hyphen
  return str.replace(/[^a-zA-Z0-9\-]/g, '');
}

function formatFilename(prefix, template, params) {
  let name = template;
  name = name.replace(/{prefix}/g, prefix);
  name = name.replace(/{immatriculation}/g, cleanString(params.immatriculation));
  name = name.replace(/{annee}/g, cleanString(params.annee));
  name = name.replace(/{numSinistre}/g, cleanString(params.numSinistre));
  name = name.replace(/{numPolice}/g, cleanString(params.numPolice));
  name = name.replace(/{numChronoCheque}/g, cleanString(params.numChronoCheque));
  name = name.replace(/{natureCheque}/g, cleanString(params.natureCheque));
  name = name.replace(/{banque}/g, cleanString(params.banque));
  name = name.replace(/{intermediaire}/g, cleanString(params.intermediaire));
  name = name.replace(/{increment}/g, params.increment);
  
  // Ensure it has .jpg extension
  if (!name.toLowerCase().endsWith('.jpg') && !name.toLowerCase().endsWith('.jpeg')) {
    name += '.jpg';
  }
  return name;
}

module.exports = {
  cleanString,
  formatFilename,
};
