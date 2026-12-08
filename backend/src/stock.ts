export function availableStock(physical: number, reserved: number): number {
  return physical - reserved;
}
