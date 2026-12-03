// Round Off helper shared by Create Bill and Prescription-wise Billing.
// Returns the whole-rupee amount and the adjustment (positive = rounded up, negative = rounded down).
export const roundToRupee = (amount: number): { rounded: number; adjustment: number } => {
  const a = Number(amount) || 0;
  const rounded = Math.round(a);
  return { rounded, adjustment: Math.round((rounded - a) * 100) / 100 };
};
