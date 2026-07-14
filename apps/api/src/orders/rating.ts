import { query, queryOne } from '../db/pool';
import { CourierFactory } from '../couriers/core/CourierFactory';

export interface RateInput {
  courierId: string;
  sellerId: string;
  weightKg: number;
  paymentMode: 'prepaid' | 'cod';
  codAmount: number;
}

export interface RateResult {
  courierId: string;
  courierName: string;
  courierCode: string;
  baseFreight: number;
  codCharge: number;
  marginApplied: number;
  totalFreight: number;
}

export async function calculateRate(input: RateInput): Promise<RateResult | null> {
  const courier = await queryOne<{ id: string; name: string; code: string }>(
    `SELECT id, name, code FROM couriers WHERE id = $1 AND status = 'active'`,
    [input.courierId],
  );
  if (!courier) return null;

  const rateCard = await queryOne<{
    base_rate: string; additional_rate_per_kg: string; cod_charge_fixed: string; cod_charge_pct: string; seller_id?: string;
  }>(
    `SELECT base_rate, additional_rate_per_kg, cod_charge_fixed, cod_charge_pct, seller_id
     FROM rate_cards
     WHERE courier_id = $1 AND is_active = true
       AND min_weight_kg <= $2 AND max_weight_kg >= $2
       AND (seller_id = $3 OR seller_id IS NULL)
     ORDER BY seller_id NULLS LAST, base_rate ASC LIMIT 1`,
    [input.courierId, input.weightKg, input.sellerId],
  );
  if (!rateCard) return null;

  const baseRate = parseFloat(rateCard.base_rate);
  const perKg = parseFloat(rateCard.additional_rate_per_kg);
  const codFixed = parseFloat(rateCard.cod_charge_fixed);
  const codPct = parseFloat(rateCard.cod_charge_pct);

  const baseFreight = baseRate + Math.max(0, input.weightKg - 0.5) * perKg;
  const codCharge = input.paymentMode === 'cod'
    ? Math.max(codFixed, (input.codAmount || 0) * (codPct / 100))
    : 0;

  const margin = await getMargin(input.sellerId, input.courierId);
  const isCustomRate = rateCard.seller_id != null;
  const marginApplied = isCustomRate ? 0 : (margin.type === 'fixed' ? margin.value : baseFreight * (margin.value / 100));

  const totalFreight = Math.round((baseFreight + codCharge + marginApplied) * 100) / 100;

  return {
    courierId: courier.id,
    courierName: courier.name,
    courierCode: courier.code,
    baseFreight: Math.round(baseFreight * 100) / 100,
    codCharge: Math.round(codCharge * 100) / 100,
    marginApplied: Math.round(marginApplied * 100) / 100,
    totalFreight,
  };
}

async function getMargin(sellerId: string, courierId: string): Promise<{ type: 'fixed' | 'percentage'; value: number }> {
  let row = await queryOne<{ margin_type: string; margin_value: string }>(
    `SELECT margin_type, margin_value FROM margin_settings
     WHERE seller_id = $1 AND courier_id = $2 AND is_active = true LIMIT 1`,
    [sellerId, courierId],
  );
  if (!row) {
    row = await queryOne(
      `SELECT margin_type, margin_value FROM margin_settings
       WHERE seller_id = $1 AND courier_id IS NULL AND is_active = true LIMIT 1`,
      [sellerId],
    );
  }
  if (!row) {
    row = await queryOne(
      `SELECT margin_type, margin_value FROM margin_settings
       WHERE seller_id IS NULL AND courier_id IS NULL AND is_active = true LIMIT 1`,
    );
  }
  return row
    ? { type: row.margin_type as 'fixed' | 'percentage', value: parseFloat(row.margin_value) }
    : { type: 'fixed', value: 5 };
}

/** Picks the cheapest serviceable, enabled courier for this seller + destination. */
export async function autoAllocateCourier(
  sellerId: string,
  originPincode: string,
  destPincode: string,
  weightKg: number,
  paymentMode: 'prepaid' | 'cod',
  codAmount: number,
): Promise<RateResult | null> {
  console.log(`[AUTO ALLOCATE] Start: seller=${sellerId}, origin=${originPincode}, dest=${destPincode}, weight=${weightKg}, mode=${paymentMode}`);
  const enabledCouriers = await query<{ courier_id: string, priority: number, code: string }>(
    `SELECT mca.courier_id, mca.priority, c.code FROM merchant_courier_access mca
     JOIN couriers c ON c.id = mca.courier_id
     WHERE mca.seller_id = $1 AND mca.is_enabled = true AND c.status = 'active'`,
    [sellerId],
  );
  console.log(`[AUTO ALLOCATE] Enabled couriers for seller:`, enabledCouriers.length);
  if (!enabledCouriers.length) return null;

  const courierPriorityMap = new Map(enabledCouriers.map((c) => [c.courier_id, c.priority || 0]));

  const serviceabilityPromises = enabledCouriers.map(async (c) => {
    try {
      const provider = CourierFactory.getProvider(c.code);
      const res = await provider.checkServiceability({
        pickup_pincode: originPincode,
        delivery_pincode: destPincode,
        payment_mode: paymentMode === 'cod' ? 'COD' : 'PREPAID',
        weight: weightKg * 1000,
        order_amount: codAmount,
      });
      if (res.is_serviceable) {
        return c.courier_id;
      }
      return null;
    } catch (e: any) {
      console.log(`[AUTO ALLOCATE] Provider error for ${c.code}:`, e.message || 'Unknown error');
      return null;
    }
  });

  const serviceableResults = await Promise.all(serviceabilityPromises);
  const serviceableCourierIds = serviceableResults.filter(Boolean) as string[];

  console.log(`[AUTO ALLOCATE] Serviceable couriers for ${destPincode} from live APIs:`, serviceableCourierIds.length);
  if (!serviceableCourierIds.length) return null;

  const rates: (RateResult & { priority: number })[] = [];
  for (const cid of serviceableCourierIds) {
    const rate = await calculateRate({ courierId: cid, sellerId, weightKg, paymentMode, codAmount });
    if (rate) rates.push({ ...rate, priority: courierPriorityMap.get(cid) || 0 });
    else console.log(`[AUTO ALLOCATE] rate calc failed for courier_id: ${cid}`);
  }
  console.log(`[AUTO ALLOCATE] Valid rates generated:`, rates.length);
  if (!rates.length) return null;

  rates.sort((a, b) => {
    if (b.priority !== a.priority) {
      return a.priority - b.priority; // Lowest number first (e.g., Priority 1 beats Priority 8)
    }
    return a.totalFreight - b.totalFreight; // Cheapest first if priorities match
  });
  console.log(`[AUTO ALLOCATE] Picked courier_id: ${rates[0].courierId} with priority ${rates[0].priority}`);
  return rates[0];
}
