export type WeeklyPositionInput = {
  stock: number
  standardPo: number
  extraPo: number
  weekly: number
  plannedExtra: number
  shipped: number
}

export function weekStartFor(value: string): string {
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : new Date().toISOString().slice(0, 10)
  const date = new Date(`${safe}T12:00:00`)
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  return date.toISOString().slice(0, 10)
}

export function calculateWeeklyPosition(input: WeeklyPositionInput) {
  const target = input.weekly + input.plannedExtra
  const openPo = input.standardPo + input.extraPo
  const remainingThisWeek = Math.max(0, target - input.shipped)
  const make = Math.max(0, remainingThisWeek + input.weekly - (input.stock + openPo))
  return {
    target,
    openPo,
    remainingThisWeek,
    make,
    progress: target > 0 ? Math.min(100, input.shipped / target * 100) : 0,
  }
}

export function canReceiveQuantity(quantity: number, openPoQuantity: number): boolean {
  return Number.isInteger(quantity) && quantity > 0 && quantity <= openPoQuantity
}

export function canDispatchQuantity(quantity: number, physicalStock: number): boolean {
  return Number.isInteger(quantity) && quantity > 0 && quantity <= physicalStock
}

/** Standard-price cores must remain below the extra-price tier. */
export function validPriceTier(type: "Standard" | "Extra", standardPrice: number, enteredPrice: number): boolean {
  if (!Number.isFinite(enteredPrice) || enteredPrice < 0) return false
  if (type === "Extra" && standardPrice > 0) return enteredPrice > standardPrice
  return true
}
