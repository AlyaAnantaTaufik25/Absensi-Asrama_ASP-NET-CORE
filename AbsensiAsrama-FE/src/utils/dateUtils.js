/**
 * Utilitas tanggal & waktu lokal (WIB / device local time)
 * Menghindari bug pergeseran hari akibat UTC toISOString()
 */

export function getTodayLocalISO(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeLocalHHMM(dateObj = new Date()) {
  const h = String(dateObj.getHours()).padStart(2, "0");
  const m = String(dateObj.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

export function isPastDateISO(dateStr) {
  if (!dateStr) return false;
  return dateStr < getTodayLocalISO();
}

export function isPastTimeForDate(dateStr, timeStr) {
  if (!timeStr) return false;
  const targetDate = dateStr || getTodayLocalISO();
  const today = getTodayLocalISO();
  if (targetDate < today) return true;
  if (targetDate > today) return false;
  return timeStr < getCurrentTimeLocalHHMM();
}
