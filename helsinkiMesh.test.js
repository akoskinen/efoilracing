import { gk25ToLatLng } from './helsinkiMesh.js';

// Tuorinniemi, the point the published GK25 coordinates were checked against.
const ll = gk25ToLatLng(25502241.43, 6674705.68);
if (Math.abs(ll.lat - 60.185185) > 1e-5) throw new Error('lat ' + ll.lat);
if (Math.abs(ll.lng - 25.040395) > 1e-5) throw new Error('lng ' + ll.lng);

console.log('helsinki mesh tests ok', ll.lat.toFixed(6), ll.lng.toFixed(6));
