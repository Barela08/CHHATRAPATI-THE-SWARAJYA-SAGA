import type { LanguageCode } from '../types/game';

export interface LocalizedStrings {
  gameTitle: string;
  gameSubtitleDeva: string;
  brandAttribution: string;
  phaseLabel: string;
  startGame: string;
  resume: string;
  restart: string;
  settings: string;
  about: string;
  mainMenu: string;
  playAgain: string;
  tryAgain: string;
  close: string;
  save: string;
  resetDefaults: string;
  loadingStages: Record<'init' | 'terrain' | 'fort' | 'characters' | 'audio' | 'ready', string>;
  hud: {
    playerRole: string;
    hp: string;
    stamina: string;
    objectiveTitle: string;
    objectiveText: string;
    objectiveDone: string;
    enemiesLeft: string;
    wave: string;
    score: string;
    talwarLabel: string;
    dhalLabel: string;
    dodgeLabel: string;
    interactHint: string;
    parryFlash: string;
    guardBreak: string;
    controlHintDesktop: string;
    pause: string;
    mute: string;
    unmute: string;
  };
  speakerNames: {
    shivaji: string;
    mavla: string;
    system: string;
  };
  subtitles: Record<string, string>;
  pauseModal: {
    title: string;
    subtitle: string;
  };
  endModal: {
    victoryTitle: string;
    victorySubtitle: string;
    defeatTitle: string;
    defeatSubtitle: string;
    clearTime: string;
    hitsLanded: string;
    parries: string;
    damageTaken: string;
    score: string;
    best: string;
    rank: string;
  };
  settingsModal: {
    title: string;
    graphics: string;
    quality: string;
    qualityLow: string;
    qualityMedium: string;
    qualityHigh: string;
    renderScale: string;
    shadows: string;
    fog: string;
    audio: string;
    masterVolume: string;
    sfxVolume: string;
    ambienceVolume: string;
    controls: string;
    mouseSensitivity: string;
    invertY: string;
    touchControls: string;
    touchAuto: string;
    touchAlways: string;
    touchOff: string;
    interface: string;
    language: string;
    theme: string;
    themeDark: string;
    themeLight: string;
  };
  aboutModal: {
    title: string;
    tabs: {
      overview: string;
      controls: string;
      architecture: string;
    };
    historicalNoteTitle: string;
    historicalNoteBody: string;
    playerIdentityTitle: string;
    playerIdentityBody: string;
    hackifyCreditTitle: string;
    hackifyCreditBody: string;
    mpStatusTitle: string;
    mpStatusBody: string;
    mpPendingList: string[];
    controlsList: Array<{ key: string; action: string }>;
  };
}

export const STRINGS: Record<LanguageCode, LocalizedStrings> = {
  en: {
    gameTitle: 'CHHATRAPATI',
    gameSubtitleDeva: 'छत्रपती: स्वराज्यगाथा',
    brandAttribution: 'A Product of HackifyPro',
    phaseLabel: 'The Swarajya Saga · Phase 1 Prototype',
    startGame: 'Start Game',
    resume: 'Resume',
    restart: 'Restart',
    settings: 'Settings',
    about: 'Chronicle & Info',
    mainMenu: 'Main Menu',
    playAgain: 'Play Again',
    tryAgain: 'Try Again',
    close: 'Close',
    save: 'Done',
    resetDefaults: 'Reset Defaults',
    loadingStages: {
      init: 'Initializing Babylon.js WebGL Engine…',
      terrain: 'Sculpting Sahyadri plateau & Shivneri cliffside…',
      fort: 'Raising Maha Darwaza & basalt bastions…',
      characters: 'Mustering Mavla guard & royal command AI…',
      audio: 'Tuning Sahyadri wind & war drum ambience…',
      ready: 'Fort courtyard ready.',
    },
    hud: {
      playerRole: 'Mavla Guard',
      hp: 'HP',
      stamina: 'STAM',
      objectiveTitle: 'Objective',
      objectiveText: 'Defend Shivneri Courtyard',
      objectiveDone: 'Courtyard Secured',
      enemiesLeft: 'Hostiles',
      wave: 'Wave',
      score: 'Score',
      talwarLabel: 'Talwar',
      dhalLabel: 'Dhal Block',
      dodgeLabel: 'Dodge',
      interactHint: 'Press E — Report to Maharaj',
      parryFlash: 'PARRY',
      guardBreak: 'GUARD BROKEN',
      controlHintDesktop: 'WASD Move · Shift Sprint · Space Jump · LMB/J Attack · RMB/K Block · Q Dodge · Esc Pause',
      pause: 'Pause',
      mute: 'Mute',
      unmute: 'Unmute',
    },
    speakerNames: {
      shivaji: 'Chhatrapati Shivaji Maharaj (AI)',
      mavla: 'Mavla Scout',
      system: 'Courtyard Watch',
    },
    subtitles: {
      opening: 'Mavlas! Hold the courtyard before the Maha Darwaza. Stand firm with shield and steel — Swarajya endures through discipline.',
      wave2: 'Reinforcements breach the east flank! Watch the spearmen and protect the bastion terrace.',
      shivaji_report: 'Well fought, Mavla. A fort is held not by stone alone, but by the courage of those who stand upon it. Stay vigilant.',
      low_hp: 'Your guard falters! Raise your dhal or dodge to recover your breath.',
      victory: 'The courtyard stands clear. Har Har Mahadev — Swarajya prevails at Shivneri.',
      defeat: 'The line has broken. Regroup and return to defend the fort.',
    },
    pauseModal: {
      title: 'Game Paused',
      subtitle: 'Shivneri Fort · Courtyard Defense',
    },
    endModal: {
      victoryTitle: 'Courtyard Secured',
      victorySubtitle: 'You defended the Maha Darwaza courtyard against all waves.',
      defeatTitle: 'Fallen in Battle',
      defeatSubtitle: 'The enemy broke through the Shivneri guard post.',
      clearTime: 'Time',
      hitsLanded: 'Hits',
      parries: 'Parries',
      damageTaken: 'Damage Taken',
      score: 'Score',
      best: 'Best',
      rank: 'Rank',
    },
    settingsModal: {
      title: 'Settings',
      graphics: 'Graphics',
      quality: 'Quality Preset',
      qualityLow: 'Low (Mobile Saver)',
      qualityMedium: 'Medium (Balanced)',
      qualityHigh: 'High (Desktop)',
      renderScale: 'Render Scale',
      shadows: 'Dynamic Shadows',
      fog: 'Atmospheric Valley Fog',
      audio: 'Audio',
      masterVolume: 'Master Volume',
      sfxVolume: 'Combat SFX',
      ambienceVolume: 'Wind & Drums',
      controls: 'Controls',
      mouseSensitivity: 'Camera Sensitivity',
      invertY: 'Invert Camera Y',
      touchControls: 'Mobile Touch Controls',
      touchAuto: 'Auto-Detect',
      touchAlways: 'Always Show',
      touchOff: 'Hidden',
      interface: 'Interface',
      language: 'Language',
      theme: 'UI Theme',
      themeDark: 'Dark Basalt',
      themeLight: 'Light Parchment',
    },
    aboutModal: {
      title: 'About & Controls',
      tabs: {
        overview: 'Historical Note',
        controls: 'Controls',
        architecture: 'Phase 1 Scope',
      },
      historicalNoteTitle: 'Historical Authenticity & Distinction',
      historicalNoteBody:
        'This Phase 1 playable prototype is inspired by Shivneri Fort in the Sahyadri range (birthplace of Chhatrapati Shivaji Maharaj, 1630). The courtyard skirmish scenario is a fictional gameplay prototype designed to test third-person movement, combat, collision, and independent commander AI. It does not claim to depict a specific documented battle at Shivneri.',
      playerIdentityTitle: 'Playable Role: Maratha Mavla',
      playerIdentityBody:
        'You play as a Maratha Mavla soldier serving Swarajya. Chhatrapati Shivaji Maharaj is represented respectfully as an independent, AI-controlled royal commander observing and directing the courtyard from the upper darbar terrace.',
      hackifyCreditTitle: 'Branding & Ownership',
      hackifyCreditBody:
        'CHHATRAPATI: THE SWARAJYA SAGA is a product of HackifyPro. Built using TypeScript, React, Tailwind CSS, and Babylon.js.',
      mpStatusTitle: 'Multiplayer & Pending Roadmap',
      mpStatusBody:
        'Phase 1 intentionally ships as a genuine single-player vertical slice with strict client-server interfaces prepared under src/types/multiplayer.ts. No fake or simulated online players are shown.',
      mpPendingList: [
        'Pending: Dedicated authoritative WebSocket game server with server-side combat validation.',
        'Pending: Party creation, lobby matchmaking, reconnection, and RBAC authentication with 2FA.',
        'Pending: Recorded Marathi/Hindi voice acting studio tracks (Phase 1 uses procedural Web Audio ambience & SFX).',
        'Pending: Full multi-chapter campaign (Torna, Pratapgad, Panhala, Sinhagad, Raigad), horseback riding, and cloth physics.',
      ],
      controlsList: [
        { key: 'W A S D / Arrows', action: 'Move Mavla relative to camera' },
        { key: 'Shift', action: 'Sprint across courtyard' },
        { key: 'Space', action: 'Jump (with coyote time & input buffer)' },
        { key: 'Mouse Drag / Right Pad', action: 'Orbit third-person camera (scroll to zoom)' },
        { key: 'Left Click / J', action: 'Talwar slash (3-step combo)' },
        { key: 'Right Click / K', action: 'Raise Dhal shield (timed press parries)' },
        { key: 'Q', action: 'Evasive dodge roll' },
        { key: 'E', action: 'Interact / Report to Maharaj on terrace' },
        { key: 'M', action: 'Open / Close Empire War Map' },
        { key: 'N', action: 'Mute / Unmute audio' },
        { key: 'Esc / P', action: 'Pause menu' },
        { key: 'R', action: 'Quick restart' },
      ],
    },
  },
  mr: {
    gameTitle: 'छत्रपती',
    gameSubtitleDeva: 'छत्रपती: स्वराज्यगाथा',
    brandAttribution: 'HackifyPro चे उत्पादन',
    phaseLabel: 'स्वराज्यगाथा · टप्पा १ प्रोटोटाइप',
    startGame: 'खेळ सुरू करा',
    resume: 'पुढे चालू ठेवा',
    restart: 'पुन्हा सुरू करा',
    settings: 'सेटिंग्ज',
    about: 'इतिहास व माहिती',
    mainMenu: 'मुख्य मेनू',
    playAgain: 'पुन्हा खेळा',
    tryAgain: 'पुन्हा प्रयत्न करा',
    close: 'बंद करा',
    save: 'पूर्ण',
    resetDefaults: 'मूळ सेटिंग्ज',
    loadingStages: {
      init: 'Babylon.js 3D इंजिन सुरू होत आहे…',
      terrain: 'सह्याद्री पठार व शिवनेरी कडे तयार होत आहेत…',
      fort: 'महादरवाजा व बुरुज उभारत आहेत…',
      characters: 'मावळे सैनिक व महाराज AI तयार होत आहेत…',
      audio: 'सह्याद्री वारा व ढोल-ताशा आवाज सज्ज होत आहेत…',
      ready: 'किल्ल्याचे आवार सज्ज आहे.',
    },
    hud: {
      playerRole: 'मावळा रक्षक',
      hp: 'प्राण',
      stamina: 'दम',
      objectiveTitle: 'उद्दिष्ट',
      objectiveText: 'शिवनेरीचे आवार रक्षण करा',
      objectiveDone: 'आवार सुरक्षित झाले',
      enemiesLeft: 'शत्रू',
      wave: 'लाट',
      score: 'गुण',
      talwarLabel: 'तलवार',
      dhalLabel: 'ढाल बचाव',
      dodgeLabel: 'चुकवा',
      interactHint: 'E दाबा — महाराजांना अभिवादन करा',
      parryFlash: 'परतवून लावले',
      guardBreak: 'बचाव तुटला',
      controlHintDesktop: 'WASD चाला · Shift धावा · Space उडी · LMB/J वार · RMB/K ढाल · Q चुकवा · Esc थांबा',
      pause: 'थांबा',
      mute: 'मूक',
      unmute: 'आवाज सुरू',
    },
    speakerNames: {
      shivaji: 'छत्रपती शिवाजी महाराज (AI)',
      mavla: 'मावळा हेर',
      system: 'गड पहारा',
    },
    subtitles: {
      opening: 'मावळ्यांनो! महादरवाज्यापुढील आवार सांभाळा. ढाल आणि तलवार सज्ज ठेवा — स्वराज्य शिस्तीने टिकते.',
      wave2: 'पूर्व बाजूने शत्रूंची दुसरी तुकडी येत आहे! भालदारांवर लक्ष ठेवा आणि बुरुजाचे रक्षण करा.',
      shivaji_report: 'शाब्बास मावळ्या! गड केवळ दगडांनी नव्हे, तर त्यावर उभ्या असलेल्या वीरांच्या धैर्याने टिकतो. सावध रहा.',
      low_hp: 'तुमचा दम कमी होत आहे! ढाल उचला किंवा बाजूला सरका.',
      victory: 'आवार सुरक्षित झाले. हर हर महादेव — शिवनेरीवर स्वराज्य अबाधित आहे.',
      defeat: 'फळी फुटली. पुन्हा एकत्र येऊन गडाचे रक्षण करा.',
    },
    pauseModal: {
      title: 'खेळ थांबवला',
      subtitle: 'शिवनेरी किल्ला · आवार रक्षण',
    },
    endModal: {
      victoryTitle: 'आवार सुरक्षित!',
      victorySubtitle: 'तुम्ही महादरवाज्याच्या आवाराचे यशस्वी रक्षण केले.',
      defeatTitle: 'लढाईत पतन',
      defeatSubtitle: 'शत्रूने शिवनेरीची चौकी ओलांडली.',
      clearTime: 'वेळ',
      hitsLanded: 'अचूक वार',
      parries: 'बचाव प्रतिहल्ले',
      damageTaken: 'झालेली जखम',
      score: 'गुण',
      best: 'सर्वोत्तम',
      rank: 'दर्जा',
    },
    settingsModal: {
      title: 'सेटिंग्ज',
      graphics: 'ग्राफिक्स',
      quality: 'गुणवत्ता',
      qualityLow: 'कमी (मोबाईलसाठी)',
      qualityMedium: 'मध्यम (संतुलित)',
      qualityHigh: 'उच्च (डेस्कटॉप)',
      renderScale: 'रेंडर स्केल',
      shadows: 'डायनॅमिक सावल्या',
      fog: 'दरीतील धुके',
      audio: 'आवाज',
      masterVolume: 'मुख्य आवाज',
      sfxVolume: 'लढाई आवाज',
      ambienceVolume: 'वारा व ढोल',
      controls: 'नियंत्रणे',
      mouseSensitivity: 'कॅमेरा संवेदनशीलता',
      invertY: 'कॅमेरा Y उलट करा',
      touchControls: 'मोबाईल टच नियंत्रणे',
      touchAuto: 'स्वयंचलित',
      touchAlways: 'नेहमी दाखवा',
      touchOff: 'लपवा',
      interface: 'इंटरफेस',
      language: 'भाषा',
      theme: 'थीम',
      themeDark: 'गडद कातळ',
      themeLight: 'उजळ ताम्रपत्र',
    },
    aboutModal: {
      title: 'माहिती व नियंत्रणे',
      tabs: {
        overview: 'ऐतिहासिक नोंद',
        controls: 'नियंत्रणे',
        architecture: 'टप्पा १ व्याप्ती',
      },
      historicalNoteTitle: 'ऐतिहासिक अचूकता आणि स्पष्टता',
      historicalNoteBody:
        'हा टप्पा १ खेळण्यायोग्य प्रोटोटाइप सह्याद्रीतील शिवनेरी किल्ल्यावरून (छत्रपती शिवाजी महाराजांचे जन्मस्थान, १६३०) प्रेरित आहे. आवारातील चकमक ही हालचाल, लढाई आणि AI तपासणीसाठी तयार केलेली काल्पनिक प्रशिक्षण रचना आहे.',
      playerIdentityTitle: 'खेळाडूची भूमिका: मराठा मावळा',
      playerIdentityBody:
        'तुम्ही स्वराज्याची सेवा करणारे मराठा मावळा सैनिक म्हणून खेळता. छत्रपती शिवाजी महाराज स्वतंत्र AI नियंत्रित सेनापती म्हणून दरबार चौथऱ्यावरून लक्ष ठेवतात.',
      hackifyCreditTitle: 'निर्मिती व ब्रँडिंग',
      hackifyCreditBody: 'छत्रपती: स्वराज्यगाथा हे HackifyPro चे उत्पादन आहे.',
      mpStatusTitle: 'मल्टीप्लेअर व पुढील कामे',
      mpStatusBody:
        'टप्पा १ मध्ये खोटा मल्टीप्लेअर नाही. खऱ्या वेबसॉकेट सर्व्हरसाठी आवश्यक इंटरफेस src/types/multiplayer.ts मध्ये तयार केले आहेत.',
      mpPendingList: [
        'प्रलंबित: अधिकृत मल्टीप्लेअर सर्व्हर आणि सर्व्हर-बाजूची पडताळणी.',
        'प्रलंबित: पार्टी, मॅचमेकिंग आणि 2FA सुरक्षा प्रणाली.',
        'प्रलंबित: मराठी/हिंदी प्रत्यक्ष ध्वनीमुद्रण (सध्या वेब ऑडिओ प्रभाव आहेत).',
        'प्रलंबित: तोरणा, प्रतापगड, पन्हाळा, सिंहगड, रायगड मोहिमा आणि घोडेस्वारी.',
      ],
      controlsList: [
        { key: 'W A S D / बाण', action: 'कॅमेऱ्यानुसार हालचाल' },
        { key: 'Shift', action: 'वेगाने धावा' },
        { key: 'Space', action: 'उडी मारा' },
        { key: 'Mouse Drag', action: 'कॅमेरा फिरवा' },
        { key: 'Left Click / J', action: 'तलवार वार' },
        { key: 'Right Click / K', action: 'ढाल बचाव' },
        { key: 'Q', action: 'वेगाने बाजूला सरका' },
        { key: 'E', action: 'महाराजांना अभिवादन' },
        { key: 'Esc / P', action: 'खेळ थांबवा' },
      ],
    },
  },
  hi: {
    gameTitle: 'छत्रपति',
    gameSubtitleDeva: 'छत्रपती: स्वराज्यगाथा',
    brandAttribution: 'HackifyPro का उत्पाद',
    phaseLabel: 'स्वराज्यगाथा · चरण 1 प्रोटोटाइप',
    startGame: 'खेल शुरू करें',
    resume: 'जारी रखें',
    restart: 'पुनः आरंभ करें',
    settings: 'सेटिंग्स',
    about: 'इतिहास और जानकारी',
    mainMenu: 'मुख्य मेनू',
    playAgain: 'फिर से खेलें',
    tryAgain: 'पुनः प्रयास करें',
    close: 'बंद करें',
    save: 'पूर्ण',
    resetDefaults: 'डिफ़ॉल्ट रीसेट करें',
    loadingStages: {
      init: 'Babylon.js 3D इंजन शुरू हो रहा है…',
      terrain: 'सह्याद्री पठार और शिवनेरी चट्टानें बन रही हैं…',
      fort: 'महादरवाजा और बुर्ज खड़े हो रहे हैं…',
      characters: 'मावला रक्षक और महाराज AI तैयार हो रहे हैं…',
      audio: 'सह्याद्री हवा और रणभेरी ध्वनि तैयार हो रही है…',
      ready: 'किले का प्रांगण तैयार है।',
    },
    hud: {
      playerRole: 'मावला रक्षक',
      hp: 'स्वास्थ्य',
      stamina: 'ऊर्जा',
      objectiveTitle: 'उद्देश्य',
      objectiveText: 'शिवनेरी प्रांगण की रक्षा करें',
      objectiveDone: 'प्रांगण सुरक्षित हुआ',
      enemiesLeft: 'शत्रु',
      wave: 'लहर',
      score: 'अंक',
      talwarLabel: 'तलवार',
      dhalLabel: 'ढाल बचाव',
      dodgeLabel: 'बचें',
      interactHint: 'E दबाएँ — महाराज को रिपोर्ट करें',
      parryFlash: 'पलटवार',
      guardBreak: 'बचाव टूटा',
      controlHintDesktop: 'WASD चलें · Shift दौड़ें · Space कूदें · LMB/J वार · RMB/K ढाल · Q चकमा · Esc रोकें',
      pause: 'रोकें',
      mute: 'म्यूट',
      unmute: 'ध्वनि चालू',
    },
    speakerNames: {
      shivaji: 'छत्रपति शिवाजी महाराज (AI)',
      mavla: 'मावला गुप्तचर',
      system: 'दुर्ग पहरा',
    },
    subtitles: {
      opening: 'मावलाओ! महादरवाजे के आगे का प्रांगण संभालो। ढाल और तलवार तैयार रखो — स्वराज्य अनुशासन से टिका रहता है।',
      wave2: 'पूर्वी दिशा से शत्रुओं की दूसरी टुकड़ी आ रही है! भालाधारियों से सावधान रहें और बुर्ज की रक्षा करें।',
      shivaji_report: 'शाबाश मावला! किला केवल पत्थरों से नहीं, बल्कि उस पर खड़े वीरों के साहस से सुरक्षित रहता है। सतर्क रहें।',
      low_hp: 'आपकी शक्ति घट रही है! ढाल उठाएँ या पीछे हटें।',
      victory: 'प्रांगण सुरक्षित है। हर हर महादेव — शिवनेरी पर स्वराज्य विजयी रहा।',
      defeat: 'रक्षा पंक्ति टूट गई। फिर से संगठित होकर किले की रक्षा करें।',
    },
    pauseModal: {
      title: 'खेल रोका गया',
      subtitle: 'शिवनेरी किला · प्रांगण रक्षा',
    },
    endModal: {
      victoryTitle: 'प्रांगण सुरक्षित!',
      victorySubtitle: 'आपने महादरवाजा प्रांगण की सफलतापूर्वक रक्षा की।',
      defeatTitle: 'युद्ध में पराजय',
      defeatSubtitle: 'शत्रुओं ने शिवनेरी चौकी तोड़ दी।',
      clearTime: 'समय',
      hitsLanded: 'सफल वार',
      parries: 'पलटवार',
      damageTaken: 'क्षति',
      score: 'अंक',
      best: 'सर्वश्रेष्ठ',
      rank: 'श्रेणी',
    },
    settingsModal: {
      title: 'सेटिंग्स',
      graphics: 'ग्राफिक्स',
      quality: 'गुणवत्ता',
      qualityLow: 'निम्न (मोबाइल)',
      qualityMedium: 'मध्यम (संतुलित)',
      qualityHigh: 'उच्च (डेस्कटॉप)',
      renderScale: 'रेंडर स्केल',
      shadows: 'छाया प्रभाव',
      fog: 'घाटी की धुंध',
      audio: 'ऑडियो',
      masterVolume: 'मुख्य ध्वनि',
      sfxVolume: 'युद्ध ध्वनि',
      ambienceVolume: 'हवा और ढोल',
      controls: 'नियंत्रण',
      mouseSensitivity: 'कैमरा संवेदनशीलता',
      invertY: 'कैमरा Y उल्टा करें',
      touchControls: 'मोबाइल टच नियंत्रण',
      touchAuto: 'स्वचालित',
      touchAlways: 'हमेशा दिखाएँ',
      touchOff: 'छुपाएँ',
      interface: 'इंटरफ़ेस',
      language: 'भाषा',
      theme: 'थीम',
      themeDark: 'गहरा बेसाल्ट',
      themeLight: 'हल्का पांडुलिपि',
    },
    aboutModal: {
      title: 'जानकारी और नियंत्रण',
      tabs: {
        overview: 'ऐतिहासिक टिप्पणी',
        controls: 'नियंत्रण',
        architecture: 'चरण 1 दायरा',
      },
      historicalNoteTitle: 'ऐतिहासिक प्रामाणिकता और स्पष्टता',
      historicalNoteBody:
        'यह चरण 1 प्रोटोटाइप सह्याद्री स्थित शिवनेरी किले (छत्रपति शिवाजी महाराज की जन्मभूमि, 1630) से प्रेरित है। प्रांगण संघर्ष एक काल्पनिक परीक्षण दृश्य है और किसी विशिष्ट ऐतिहासिक युद्ध का दावा नहीं करता।',
      playerIdentityTitle: 'खिलाड़ी भूमिका: मराठा मावला',
      playerIdentityBody:
        'आप स्वराज्य की सेवा करने वाले मराठा मावला सैनिक के रूप में खेलते हैं। छत्रपति शिवाजी महाराज स्वतंत्र AI सेनापति के रूप में दरबार चबूतरे से संचालन करते हैं।',
      hackifyCreditTitle: 'ब्रांडिंग और स्वामित्व',
      hackifyCreditBody: 'छत्रपति: स्वराज्यगाथा HackifyPro का उत्पाद है।',
      mpStatusTitle: 'मल्टीप्लेयर रोडमैप',
      mpStatusBody:
        'चरण 1 में कोई नकली मल्टीप्लेयर नहीं है। वास्तविक वेबसॉकेट सर्वर हेतु इंटरफ़ेस src/types/multiplayer.ts में तैयार हैं।',
      mpPendingList: [
        'लंबित: अधिकृत मल्टीप्लेयर सर्वर और सर्वर-साइड सत्यापन।',
        'लंबित: पार्टी, मैचमेकिंग और 2FA सुरक्षा प्रणाली।',
        'लंबित: मराठी/हिंदी पेशेवर वॉइस एक्टिंग (अभी वेब ऑडियो प्रभाव हैं)।',
        'लंबित: तोरणा, प्रतापगढ़, पन्हाला, सिंहगढ़, रायगढ़ अभियान और घुड़सवारी।',
      ],
      controlsList: [
        { key: 'W A S D / तीर', action: 'कैमरे के अनुसार चलें' },
        { key: 'Shift', action: 'तेज़ दौड़' },
        { key: 'Space', action: 'कूदें' },
        { key: 'Mouse Drag', action: 'कैमरा घुमाएँ' },
        { key: 'Left Click / J', action: 'तलवार वार' },
        { key: 'Right Click / K', action: 'ढाल बचाव' },
        { key: 'Q', action: 'चकमा देकर लुढ़कें' },
        { key: 'E', action: 'महाराज से संवाद' },
        { key: 'Esc / P', action: 'खेल रोकें' },
      ],
    },
  },
};
