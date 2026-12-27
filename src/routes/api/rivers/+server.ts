import { json } from '@sveltejs/kit';
import { allGauges } from '#lib/server/data.js';
import { riverNames } from '#lib/server/rivers.js';

export const GET = async () =>
  json(riverNames(await allGauges()), { headers: { 'cache-control': 'public, max-age=86400' } });
