// Den fælles forbindelse for datalaget. sync.js sætter den ved opstart (fs, db) og når familien skiftes (famRef,
// daysCol, histCol); de andre moduler i datalaget læser herfra, så de altid arbejder på den aktuelle familie.
export const F = { fs: null, db: null, famRef: null, daysCol: null, histCol: null };
