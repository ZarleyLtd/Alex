// Entry fees: per competition and player, whether the fee is paid and how.
// Club admins (and the main admin) only, so these are POST actions, not public reads.
// Amounts are kept in cents; the page sends and gets amounts (10.5 for 1050).

import { type Actor, requireClubAdmin } from "./accounts.ts";
import { requireComp } from "./competitions.ts";
import { ApiError, type Data, type Sql, amountOut, bool, optCents, optDate, optText, optUuid, str, uuidField } from "./db.ts";

// Always offered; a competition adds its own (payment_methods). Earlier entries may hold
// bank_transfer, card or online, which stay allowed on the entry that has them.
const ALWAYS = ["cash", "other"];

type FeeRow = {
  player_id: string;
  player_name: string;
  active: boolean;
  entrant: boolean;
  group_id: string | null;
  paid: boolean | null;
  amount_cents: number | null;
  paid_on: string | null;
  method: string | null;
  paid_by_player_id: string | null;
  paid_by_player_name: string | null;
  paid_by_name: string | null;
  note: string | null;
  recorded_by: string | null;
  updated_at: string | null;
};

async function feeRows(sql: Sql, compId: string, playerId: string | null = null) {
  return await sql<FeeRow[]>`
    with ids as (
      select player_id from alex.competition_players where competition_id = ${compId}
      union
      select player_id from alex.entry_fees where competition_id = ${compId}
    )
    select p.player_id, p.player_name, p.active,
           (cp.player_id is not null) as entrant, cp.group_id,
           e.paid, e.amount_cents, to_char(e.paid_on, 'YYYY-MM-DD') as paid_on, e.method,
           e.paid_by_player_id, pb.player_name as paid_by_player_name, e.paid_by_name,
           e.note, e.recorded_by, e.updated_at
      from ids
      join alex.players p on p.player_id = ids.player_id
      left join alex.competition_players cp on cp.competition_id = ${compId} and cp.player_id = ids.player_id
      left join alex.entry_fees e on e.competition_id = ${compId} and e.player_id = ids.player_id
      left join alex.players pb on pb.player_id = e.paid_by_player_id
     where (${playerId}::uuid is null or ids.player_id = ${playerId}::uuid)
     order by p.player_name
  `;
}

function feeOut(r: FeeRow) {
  return {
    playerId: r.player_id,
    playerName: r.player_name,
    active: r.active,
    entrant: r.entrant,
    groupId: r.group_id || "",
    paid: !!r.paid,
    amount: amountOut(r.amount_cents),
    paidOn: r.paid_on || "",
    method: r.method || "",
    paidByPlayerId: r.paid_by_player_id || "",
    paidByPlayerName: r.paid_by_player_name || "",
    paidByName: r.paid_by_name || "",
    note: r.note || "",
    recordedBy: r.recorded_by || "",
    updatedAt: r.updated_at || "",
  };
}

/** Every entrant of a competition with their fee (blank when nothing is recorded), and the totals. */
export async function listEntryFees(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  const clubRows = await sql<{ currency: string }[]>`select currency from alex.clubs where club_id = ${clubId}`;
  const rows = await feeRows(sql, comp.competition_id);
  const entrants = rows.filter((r) => r.entrant);
  const paid = rows.filter((r) => r.paid);
  const collected = paid.reduce((sum, r) => sum + (r.amount_cents ?? 0), 0);
  const unpaid = entrants.filter((r) => !r.paid).length;
  return {
    success: true,
    competition: { compId: comp.competition_id, name: comp.name, entryFee: amountOut(comp.entry_fee_cents), paymentMethods: comp.payment_methods || [] },
    currency: clubRows[0]?.currency || "€",
    fees: rows.map(feeOut),
    totals: {
      entrants: entrants.length,
      paid: entrants.filter((r) => r.paid).length,
      collected: amountOut(collected),
      expected: comp.entry_fee_cents === null ? null : amountOut(comp.entry_fee_cents * entrants.length),
      outstanding: comp.entry_fee_cents === null ? null : amountOut(comp.entry_fee_cents * unpaid),
    },
  };
}

/**
 * Record one player's fee. Paid with no amount or date takes the competition's fee and today.
 * Not paid clears the payment; a row with nothing left in it is removed.
 */
export async function saveEntryFee(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  const playerId = uuidField(data, "playerId", "Player");
  const known = await feeRows(sql, comp.competition_id, playerId);
  if (!known.length) throw new ApiError("That player isn't in this competition", 404);

  const paid = bool(data.paid);
  const method = str(data.method) || null;
  if (method && !ALWAYS.includes(method) && !(comp.payment_methods || []).includes(method) && method !== known[0]!.method) {
    throw new ApiError("Unknown payment method: add it to the competition's payment methods first.");
  }
  const paidByPlayerId = optUuid(data.paidByPlayerId);
  const paidByName = paidByPlayerId ? null : optText(data.paidByName, 80);
  if (paidByPlayerId) {
    const p = await sql`select 1 from alex.players where club_id = ${clubId} and player_id = ${paidByPlayerId}`;
    if (!p.length) throw new ApiError("The player who paid isn't in this club", 404);
  }
  const note = optText(data.note, 300);
  const amount = optCents(data.amount, "Amount");
  const today = new Date().toISOString().slice(0, 10);
  const fields = paid
    ? {
      paid: true,
      amount_cents: amount ?? comp.entry_fee_cents,
      paid_on: optDate(data.paidOn, "Date paid") ?? today,
      method,
      paid_by_player_id: paidByPlayerId,
      paid_by_name: paidByName,
      note,
    }
    : { paid: false, amount_cents: null, paid_on: null, method: null, paid_by_player_id: null, paid_by_name: null, note };

  if (!paid && !note) {
    await sql`delete from alex.entry_fees where competition_id = ${comp.competition_id} and player_id = ${playerId}`;
  } else {
    const row = { club_id: clubId, competition_id: comp.competition_id, player_id: playerId, ...fields, recorded_by: actor!.handle };
    await sql`
      insert into alex.entry_fees ${sql(row)}
      on conflict (competition_id, player_id) do update set
        paid = excluded.paid, amount_cents = excluded.amount_cents, paid_on = excluded.paid_on,
        method = excluded.method, paid_by_player_id = excluded.paid_by_player_id,
        paid_by_name = excluded.paid_by_name, note = excluded.note,
        recorded_by = excluded.recorded_by, updated_at = now()
    `;
  }
  const rows = await feeRows(sql, comp.competition_id, playerId);
  return { success: true, fee: rows[0] ? feeOut(rows[0]) : null };
}
