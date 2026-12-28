import type { AlertLevel, IntelReport } from './stealthSystem';
import type { FortCategory, TacticalFormationId } from './terrainGen';

/**
 * Authoritative AI Commander decision engine for Chhatrapati Shivaji Maharaj.
 *
 * STRICT ROLE INVARIANT:
 * Shivaji Maharaj is ALWAYS an independent, respectful AI commander NPC —
 * never directly controlled by a human player. He evaluates battlefield state
 * and verified spy intel to issue tactical orders with Marathi/Hindi/English cues.
 *
 * Note on Voice Audio: Audio cue keys reference procedural Web Audio war-horn/
 * cadence cues until actor-grade Marathi/Hindi recordings are provided in a CDN
 * voice pack. No fake actor audio is claimed.
 */

export type CommanderOrderId =
  | 'hold_formation'
  | 'flank_ganimi_kava'
  | 'scale_cliffs'
  | 'coastal_pincer'
  | 'breach_gate'
  | 'rally_mavlas'
  | 'victory_salute';

export interface BattlefieldContext {
  fortCategory: FortCategory;
  formation: TacticalFormationId;
  mavlaHpRatio: number; // 0..1
  enemiesRemaining: number;
  wave: number;
  stealthAlert: AlertLevel;
  intelReports: IntelReport[];
}

export interface CommanderDirective {
  orderId: CommanderOrderId;
  labelEn: string;
  labelMr: string;
  labelHi: string;
  audioCueId: 'horn_hold' | 'horn_flank' | 'horn_climb' | 'horn_naval' | 'horn_charge' | 'horn_rally' | 'horn_victory';
  voicePackStatus: 'procedural_cue_fallback' | 'cdn_actor_pack';
  tacticalBonus: string;
  isHistoricalQuote: false; // Strictly labeled gameplay directive, never fabricated historical quote
}

const DIRECTIVES: Record<CommanderOrderId, CommanderDirective> = {
  victory_salute: {
    orderId: 'victory_salute',
    labelEn: 'Stand proud, Mavlas — the fort courtyard is secured for Swarajya!',
    labelMr: 'शाबास मावळ्यांनो — गडाचे प्रांगण स्वराज्यासाठी सुरक्षित झाले!',
    labelHi: 'शाबाश मावलों — किले का प्रांगण स्वराज्य के लिए सुरक्षित हुआ!',
    audioCueId: 'horn_victory',
    voicePackStatus: 'procedural_cue_fallback',
    tacticalBonus: '+100% morale boost across squad',
    isHistoricalQuote: false,
  },
  rally_mavlas: {
    orderId: 'rally_mavlas',
    labelEn: 'Raise your Dhal shields and regroup tightly — hold your footing!',
    labelMr: 'ढाल पुढे करा आणि एकत्र व्हा — आपली जागा सोडू नका!',
    labelHi: 'ढाल आगे करो और एकजुट रहो — अपने कदम मत डिगाओ!',
    audioCueId: 'horn_rally',
    voicePackStatus: 'procedural_cue_fallback',
    tacticalBonus: '+25% parry & guard stability guidance',
    isHistoricalQuote: false,
  },
  scale_cliffs: {
    orderId: 'scale_cliffs',
    labelEn: 'Intel confirmed a quiet ledge. Send climbers up under cover of mist!',
    labelMr: 'गुप्त माहिती मिळाली आहे — धुक्याआड कड्यावरून चढाई करा!',
    labelHi: 'गुप्त सूचना मिली है — कोहरे की आड़ में चट्टान से चढ़ाई करो!',
    audioCueId: 'horn_climb',
    voicePackStatus: 'procedural_cue_fallback',
    tacticalBonus: 'Bypasses outer gatehouse ambush',
    isHistoricalQuote: false,
  },
  coastal_pincer: {
    orderId: 'coastal_pincer',
    labelEn: 'Sea raiders, swing along the reef flank while main guard draws fire!',
    labelMr: 'सागरी पथकाने किनाऱ्याच्या बाजूने वळसा घाला — मुख्य फळी लक्ष वेधून घेईल!',
    labelHi: 'समुद्री दल किनारे से घेराव डाले — मुख्य टुकड़ी ध्यान बंटाएगी!',
    audioCueId: 'horn_naval',
    voicePackStatus: 'procedural_cue_fallback',
    tacticalBonus: 'Flanks coastal bastion defenders',
    isHistoricalQuote: false,
  },
  flank_ganimi_kava: {
    orderId: 'flank_ganimi_kava',
    labelEn: 'Strike swiftly from the sides and disengage — Ganimi Kava!',
    labelMr: 'दोन्ही बाजूंनी चपळ हल्ला करा आणि मागे सरा — गनिमी कावा!',
    labelHi: 'दोनों ओर से तेज़ हमला कर पीछे हटो — गनिमी कावा!',
    audioCueId: 'horn_flank',
    voicePackStatus: 'procedural_cue_fallback',
    tacticalBonus: 'Exploits mapped patrol gaps',
    isHistoricalQuote: false,
  },
  breach_gate: {
    orderId: 'breach_gate',
    labelEn: 'Push forward together toward Maha Darwaza — break their line!',
    labelMr: 'एकत्र होऊन महादरवाजाकडे कूच करा — शत्रूची फळी फोडा!',
    labelHi: 'एक साथ महादरवाजे की ओर बढ़ो — दुश्मन की पंक्ति तोड़ो!',
    audioCueId: 'horn_charge',
    voicePackStatus: 'procedural_cue_fallback',
    tacticalBonus: 'High vanguard momentum',
    isHistoricalQuote: false,
  },
  hold_formation: {
    orderId: 'hold_formation',
    labelEn: 'Keep formation steady and await the scout pigeon report.',
    labelMr: 'व्यूहरचना स्थिर ठेवा आणि जासुसांच्या निरोपाची वाट पाहा.',
    labelHi: 'व्यूहरचना स्थिर रखो और गुप्तचर संदेश की प्रतीक्षा करो।',
    audioCueId: 'horn_hold',
    voicePackStatus: 'procedural_cue_fallback',
    tacticalBonus: 'Preserves stamina & stealth cover',
    isHistoricalQuote: false,
  },
};

export function evaluateCommanderDirective(ctx: BattlefieldContext): CommanderDirective {
  if (ctx.enemiesRemaining <= 0) {
    return DIRECTIVES.victory_salute;
  }

  if (ctx.mavlaHpRatio < 0.35) {
    return DIRECTIVES.rally_mavlas;
  }

  const hasTunnelIntel = ctx.intelReports.some((r) => r.kind === 'hidden_tunnel');
  const hasPatrolIntel = ctx.intelReports.some((r) => r.kind === 'patrol_timings');

  if (ctx.fortCategory === 'jala_durg' && ctx.formation === 'coastal_flank') {
    return DIRECTIVES.coastal_pincer;
  }

  if (ctx.fortCategory === 'giri_durg' && (hasTunnelIntel || ctx.formation === 'cliff_infiltration')) {
    return DIRECTIVES.scale_cliffs;
  }

  if (hasPatrolIntel || ctx.formation === 'ganimi_kava_pincer') {
    return DIRECTIVES.flank_ganimi_kava;
  }

  if (ctx.stealthAlert === 'compromised' || ctx.wave >= 2) {
    return DIRECTIVES.breach_gate;
  }

  return DIRECTIVES.hold_formation;
}
