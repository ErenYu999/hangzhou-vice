export interface CheatResult {
  code: string;
  titleZh: string;
  titleEn: string;
  effect:
    | 'CASH'
    | 'CLEAR_WANTED'
    | 'MAX_WANTED'
    | 'SPAWN_GT'
    | 'REPAIR_ALL'
    | 'WEATHER_RAIN'
    | 'WEATHER_NIGHT'
    | 'WEATHER_SUNSET'
    | 'FULL_NITRO';
}

const CHEAT_TABLE: Record<string, Omit<CheatResult, 'code'>> = {
  JINQIU: { titleZh: '钱江金主：+¥50,000 资金到账', titleEn: 'Qianjiang Tycoon: +¥50,000', effect: 'CASH' },
  XIHU: { titleZh: '西湖清风：通缉等级归零', titleEn: 'West Lake Breeze: Wanted Cleared', effect: 'CLEAR_WANTED' },
  FENGYUN: { titleZh: '杭城风暴：瞬间 5 星最高通缉！', titleEn: 'Hangzhou Storm: Instant 5-Star Wanted!', effect: 'MAX_WANTED' },
  WEICHI: { titleZh: '蔚驰空投：召唤顶级纯电超跑', titleEn: 'Weichi Drop: Spawn EV Supercar', effect: 'SPAWN_GT' },
  LAOWEI: { titleZh: '落胃满血：生命与车况全满', titleEn: 'Full Restore: Max Health & Armor', effect: 'REPAIR_ALL' },
  YANYU: { titleZh: '江南烟雨：切换雨夜西湖', titleEn: 'Jiangnan Rain: Misty Rain Mode', effect: 'WEATHER_RAIN' },
  NIHONG: { titleZh: '钱江霓虹：切换赛博夜景', titleEn: 'Qianjiang Neon: Cyber Night', effect: 'WEATHER_NIGHT' },
  LUORI: { titleZh: '雷峰夕照：切换落日黄金时刻', titleEn: 'Leifeng Sunset: Golden Hour', effect: 'WEATHER_SUNSET' },
  NITRO: { titleZh: '超充狂飙：氮气瞬间充满', titleEn: 'Supercharge: Full Nitro', effect: 'FULL_NITRO' },
};

/**
 * Classic GTA-style live keyboard cheat code detector.
 * Just type codes like JINQIU, XIHU, WEICHI, FENGYUN, LAOWEI, NITRO during gameplay!
 */
export class CheatCodeDetector {
  private buffer = '';
  private readonly maxLen = 14;

  public feedKey(key: string): CheatResult | null {
    if (key.length !== 1 || !/[a-zA-Z]/.test(key)) return null;
    this.buffer = (this.buffer + key.toUpperCase()).slice(-this.maxLen);
    for (const [code, info] of Object.entries(CHEAT_TABLE)) {
      if (this.buffer.endsWith(code)) {
        this.buffer = '';
        return { code, ...info };
      }
    }
    return null;
  }
}

/**
 * Tracks continuous drift combos for arcade-style score and cash payouts.
 */
export class DriftComboTracker {
  public activeMeters = 0;
  public activeScore = 0;
  public multiplier = 1;
  private graceTimer = 0;

  public update(dt: number, driftedMeters: number, speedKmh: number, crashed: boolean): { bankedCash: number; bankedScore: number } {
    if (crashed && this.activeScore > 0) {
      this.reset();
      return { bankedCash: 0, bankedScore: 0 };
    }

    if (driftedMeters > 0.02 && speedKmh > 25) {
      this.activeMeters += driftedMeters;
      this.multiplier = Math.min(5, 1 + Math.floor(this.activeMeters / 35));
      this.activeScore += driftedMeters * 12 * this.multiplier;
      this.graceTimer = 1.65;
      return { bankedCash: 0, bankedScore: 0 };
    }

    if (this.activeScore > 0) {
      this.graceTimer -= dt;
      if (this.graceTimer <= 0) {
        const score = Math.round(this.activeScore);
        const cash = score >= 150 ? Math.min(1500, Math.round(score * 0.25)) : 0;
        this.reset();
        return { bankedCash: cash, bankedScore: score };
      }
    }

    return { bankedCash: 0, bankedScore: 0 };
  }

  public reset(): void {
    this.activeMeters = 0;
    this.activeScore = 0;
    this.multiplier = 1;
    this.graceTimer = 0;
  }
}
