// Independent 24-hour world clock. Rendering and UI both read this small state
// object, so moving the slider changes the world even while player input is idle.

const STORAGE_KEY = 'stickman.worldClock';

export function formatClock(hour) {
  const total = ((Math.floor(hour * 60) % 1440) + 1440) % 1440;
  const h = String(Math.floor(total / 60)).padStart(2, '0');
  const m = String(total % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function dayPeriod(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 8) return '清晨';
  if (h >= 8 && h < 11) return '上午';
  if (h >= 11 && h < 14) return '正午';
  if (h >= 14 && h < 17) return '下午';
  if (h >= 17 && h < 19.5) return '黄昏';
  if (h >= 19.5 && h < 23) return '夜晚';
  return '深夜';
}

export class WorldClock {
  constructor() {
    this.hour = 9.5;
    this.auto = true;
    this.minutesPerSecond = 1; // one real second = one game minute; a day = 24 min
    this.onChange = null;
    this._lastMinute = -1;
    this._lastAuto = null;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Number.isFinite(saved.hour)) this.hour = ((saved.hour % 24) + 24) % 24;
      if (saved && typeof saved.auto === 'boolean') this.auto = saved.auto;
    } catch (e) {
      // Storage can be unavailable in private contexts; the clock still works.
    }
  }

  connect(callback) {
    this.onChange = callback;
    this.emit(true);
  }

  setHour(hour) {
    if (!Number.isFinite(hour)) return;
    this.hour = ((hour % 24) + 24) % 24;
    this.save();
    this.emit(true);
  }

  setAuto(value) {
    this.auto = !!value;
    this.save();
    this.emit(true);
  }

  toggleAuto() {
    this.setAuto(!this.auto);
  }

  update(dt, active = true) {
    if (!active || !this.auto || dt <= 0) return;
    const before = this.hour;
    this.hour = (this.hour + (dt * this.minutesPerSecond) / 60) % 24;
    if (this.hour < before) this.save();
    this.emit();
  }

  emit(force = false) {
    const minute = Math.floor(this.hour * 60);
    if (!force && minute === this._lastMinute && this.auto === this._lastAuto) return;
    this._lastMinute = minute;
    this._lastAuto = this.auto;
    this.onChange?.({
      hour: this.hour,
      minute,
      auto: this.auto,
      text: formatClock(this.hour),
      period: dayPeriod(this.hour),
    });
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ hour: this.hour, auto: this.auto }));
    } catch (e) {
      // Session-only clock.
    }
  }
}
