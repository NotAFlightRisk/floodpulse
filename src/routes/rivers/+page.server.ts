import { allGauges } from '#lib/server/data.js';
import { byLetter } from '#lib/server/rivers.js';

export const load = async () => ({ letters: byLetter(await allGauges()) });
