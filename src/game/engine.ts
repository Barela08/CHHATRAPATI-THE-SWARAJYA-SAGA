import {
  Color3,
  DirectionalLight,
  Engine,
  FreeCamera,
  HemisphericLight,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core';
import type {
  EndOutcome,
  EnemyAiState,
  EnemyArchetype,
  GamePhase,
  GameSettings,
  HudSnapshot,
  LoadingProgress,
  MinimapActor,
  PlayerAction,
} from '../types/game';
import { GameAudio } from './audio';
import {
  createEnemyRig,
  createMavlaPlayerRig,
  createShivajiAiRig,
  type CharacterRig,
} from './characters';
import type { ControlBindings } from './controls';
import {
  PARRY_FLASH_DURATION_SEC,
  computeStealthCrouchFactor,
  getDirectionalAttackSpec,
  type SwingDirection,
} from './directionalCombat';
import { buildShivneriEnvironment, type EnvironmentRig } from './environment';
import { InputManager } from './input';
import { ParticlePool } from './particles';
import { buildWeatherSystem, type WeatherRig } from './weather';
import { DynamicFlagSystem } from './world/DynamicFlagSystem';
import { SocketClient } from '../net/SocketClient';
import {
  COYOTE_TIME_SEC,
  ENEMY_CONFIGS,
  ENEMY_RADIUS,
  GRAVITY,
  PLAYER_DODGE_SPEED,
  PLAYER_JUMP_SPEED,
  PLAYER_RADIUS,
  PLAYER_RUN_SPEED,
  PLAYER_WALK_SPEED,
  SHIVAJI_TERRACE_POS,
  computeMissionScore,
  computeSafeCameraDistance,
  evaluateEnemyAiPolicy,
  expDampFactor,
  getTerrainHeight,
  normalizeAngleDiff,
  resolveCircleObstacles,
  resolveCombatHit,
} from './rules';
import {
  detectDeviceCapabilities,
  loadBestScore,
  saveBestScore,
} from './settings';
import { buildShivneriTerrain, type TerrainRig } from './terrain';
import { getMavlaRoleSpec, type MavlaRoleId } from './terrainGen';
import { createWorldMaterials, type WorldMaterials } from './textures';

interface EnemyEntity {
  id: number;
  archetype: EnemyArchetype;
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: EnemyAiState;
  stateTimer: number;
  strafeSign: number;
  hasToken: boolean;
  hitFlashTimer: number;
  koTimer: number;
  walkPhase: number;
  strikeFired: boolean;
}

export interface EngineCallbacks {
  onLoadingProgress: (p: LoadingProgress) => void;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase, outcome: EndOutcome) => void;
  onContextLost: () => void;
}

export class SwarajyaGameEngine {
  private canvas: HTMLCanvasElement;
  private engine: Engine;
  private scene: Scene;
  private camera: FreeCamera;
  private dirLight: DirectionalLight;
  private hemiLight: HemisphericLight;
  private shadowGenerator: ShadowGenerator | null = null;

  private materials: WorldMaterials;
  private terrainRig: TerrainRig;
  private envRig: EnvironmentRig;
  private weatherRig: WeatherRig;
  private flagSystem: DynamicFlagSystem;
  private worldSocket: SocketClient | null = null;
  private playerRig: CharacterRig;
  private shivajiRig: CharacterRig;
  private particles: ParticlePool;
  private audio: GameAudio;
  private input: InputManager;

  private callbacks: EngineCallbacks;
  private settings: GameSettings;
  private isSoftwareGl: boolean;
  private disposed = false;

  // Game state
  private phase: GamePhase = 'loading';
  private outcome: EndOutcome = null;
  private worldTime = 0;
  private elapsedSec = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private hudThrottleTimer = 0;
  private fpsSamples: number[] = [];
  private fpsEstimate = 60;
  private emberTimer = 0;

  // Subtitle queue
  private subtitleKey: string | null = null;
  private subtitleSpeaker: 'shivaji' | 'mavla' | 'system' | null = null;
  private subtitleTimer = 0;
  private lowHpWarned = false;

  // Player state
  private px = 0;
  private py = 0;
  private pz = -6.5;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pyaw = 0; // facing +Z toward Maha Darwaza on spawn!
  private grounded = true;
  private coyoteTimer = 0;
  private hp = 100;
  private maxHp = 100;
  private ghostHp = 100;
  private stamina = 100;
  private maxStamina = 100;
  private mavlaRole: MavlaRoleId = 'vanguard';
  private moveSpeedMultiplier = 1.0;
  private action: PlayerAction = 'idle';
  private actionTimer = 0;
  private comboStep = 0;
  private comboResetTimer = 0;
  private blockElapsed = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = 1;
  private hitFlashTimer = 0;
  private parryFlashTimer = 0;
  private armedSwingDir: SwingDirection = 'right';
  private activeSwingDir: SwingDirection = 'right';
  private isCrouching = false;
  private squashX = 1;
  private squashY = 1;
  private walkPhase = 0;
  private stepDistAccum = 0;
  private attackHitIds = new Set<number>();

  // Camera rig — heroic over-the-right-shoulder combat framing
  private camYaw = 0; // behind player looking North (+Z) toward Maha Darwaza
  private camPitch = 0.07;
  private camDist = 5.0;
  private camPos = new Vector3(0.85, 2.35, -11.4);
  private camLook = new Vector3(0.85, 2.15, 3.0);

  // Enemies & Wave progression
  private enemies: EnemyEntity[] = [];
  private wave = 1;
  private enemiesTotal = 7;
  private baseKillScore = 0;
  private bestScore = loadBestScore();
  private hitsLanded = 0;
  private parries = 0;
  private damageTaken = 0;
  private endBeatTimer = 0;
  private pendingOutcome: EndOutcome = null;
  private shivajiInteractCooldown = 0;

  private readonly maxAttackTokens = 2;

  constructor(
    canvas: HTMLCanvasElement,
    settings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    this.settings = { ...settings };
    this.callbacks = callbacks;

    const caps = detectDeviceCapabilities();
    this.isSoftwareGl = caps.isSoftwareRenderer;

    this.callbacks.onLoadingProgress({ progress: 12, stageKey: 'init' });

    this.engine = new Engine(canvas, !this.isSoftwareGl, {
      preserveDrawingBuffer: false,
      stencil: false,
      adaptToDeviceRatio: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });

    this.applyRenderScale();

    this.scene = new Scene(this.engine);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogColor = new Color3(0.79, 0.65, 0.5);
    this.scene.fogDensity = this.settings.fogEnabled ? 0.0085 : 0;

    this.camera = new FreeCamera('mainCam', this.camPos.clone(), this.scene);
    this.camera.minZ = 0.35;
    this.camera.maxZ = 420;
    this.camera.fov = 0.86;

    // Warm golden-hour key light + cool Sahyadri valley hemisphere fill
    this.dirLight = new DirectionalLight('sunKeyLight', new Vector3(0.55, -0.68, -0.48), this.scene);
    this.dirLight.position = new Vector3(-42, 54, 48);
    this.dirLight.diffuse = new Color3(1.0, 0.84, 0.62);
    this.dirLight.specular = new Color3(1.0, 0.88, 0.68);
    this.dirLight.intensity = 1.45;

    this.hemiLight = new HemisphericLight('skyHemiLight', new Vector3(0, 1, 0), this.scene);
    this.hemiLight.diffuse = new Color3(0.58, 0.72, 0.92);
    this.hemiLight.groundColor = new Color3(0.36, 0.28, 0.2);
    this.hemiLight.intensity = 0.72;

    if (!this.isSoftwareGl && this.settings.shadows) {
      this.shadowGenerator = new ShadowGenerator(1024, this.dirLight);
      this.shadowGenerator.useBlurExponentialShadowMap = true;
      this.shadowGenerator.blurKernel = 12;
      this.dirLight.shadowMinZ = 1;
      this.dirLight.shadowMaxZ = 140;
    }

    this.callbacks.onLoadingProgress({ progress: 34, stageKey: 'terrain' });
    this.materials = createWorldMaterials(this.scene);
    this.terrainRig = buildShivneriTerrain(
      this.scene,
      this.materials,
      !this.isSoftwareGl && this.settings.shadows
    );

    this.callbacks.onLoadingProgress({ progress: 58, stageKey: 'fort' });
    this.envRig = buildShivneriEnvironment(this.scene, this.materials, this.shadowGenerator);
    this.weatherRig = buildWeatherSystem(
      this.scene,
      this.camera,
      this.materials,
      this.dirLight,
      this.hemiLight,
      this.isSoftwareGl || this.settings.quality === 'low'
    );
    this.weatherRig.setMode(this.settings.atmosphere, this.settings.fogEnabled);
    this.envRig.setAtmosphere(this.settings.atmosphere);

    this.flagSystem = new DynamicFlagSystem(this.scene);
    this.flagSystem.registerFlag('shivneri_east_burj', 16.5, getTerrainHeight(16.5, 4.5), 4.5, 'mughal', 7.2);
    this.syncInitialFortFlag();
    this.connectWorldFlagSocket();

    this.callbacks.onLoadingProgress({ progress: 76, stageKey: 'characters' });
    this.playerRig = createMavlaPlayerRig(this.scene, this.materials);
    this.shivajiRig = createShivajiAiRig(this.scene, this.materials);
    const shivY = getTerrainHeight(SHIVAJI_TERRACE_POS.x, SHIVAJI_TERRACE_POS.z);
    this.shivajiRig.root.position.set(SHIVAJI_TERRACE_POS.x, shivY, SHIVAJI_TERRACE_POS.z);
    this.shivajiRig.root.rotation.y = 0; // facing North across the courtyard toward Maha Darwaza

    this.particles = new ParticlePool(this.scene, this.isSoftwareGl ? 36 : 64);

    this.callbacks.onLoadingProgress({ progress: 90, stageKey: 'audio' });
    this.audio = new GameAudio();
    this.audio.applySettings(this.settings);

    this.input = new InputManager(canvas, {
      onFirstGesture: () => this.audio.unlock(),
      onPauseToggle: () => {
        if (this.phase === 'playing') this.setPaused(true);
        else if (this.phase === 'paused') this.setPaused(false);
      },
      onMuteToggle: () => this.toggleMute(),
      onRestart: () => {
        if (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'gameover') {
          this.startGame();
        }
      },
      onTitleStart: () => {
        if (this.phase === 'title') {
          this.startGame();
        }
      },
    });

    this.spawnWave(1);
    this.updatePlayerVisual(0.016);
    this.handleResize();

    window.addEventListener('resize', this.handleResize);
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);

    this.callbacks.onLoadingProgress({ progress: 100, stageKey: 'ready' });
    const autostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';

    if (autostart) {
      this.startGame();
    } else {
      this.setPhase('title', null);
    }

    this.engine.runRenderLoop(this.tick);
  }

  public getInputManager(): InputManager {
    return this.input;
  }

  public setControlBindings(next: ControlBindings): void {
    this.input.setBindings(next);
  }

  public setRemappingSuspended(suspended: boolean): void {
    this.input.setRemappingSuspended(suspended);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost();
  };

  private handleResize = () => {
    if (this.disposed) return;
    this.engine.resize();
  };

  private applyRenderScale(): void {
    const baseDpr = this.isSoftwareGl ? 1.0 : Math.min(window.devicePixelRatio || 1, 2);
    const scale = this.isSoftwareGl ? 1.0 : this.settings.renderScale * baseDpr;
    this.engine.setHardwareScalingLevel(Math.max(0.5, Math.min(1.6, 1 / Math.max(0.5, scale))));
  }

  public applySettings(next: GameSettings): void {
    this.settings = { ...next };
    this.applyRenderScale();
    this.scene.fogDensity = this.settings.fogEnabled ? 0.0085 : 0;
    this.weatherRig.setMode(this.settings.atmosphere, this.settings.fogEnabled);
    this.envRig.setAtmosphere(this.settings.atmosphere);
    this.envRig.setShadowsEnabled(this.settings.shadows && !this.isSoftwareGl);
    this.audio.applySettings(this.settings);
    this.emitHud();
  }

  public toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    this.audio.applySettings(this.settings);
    this.emitHud();
  }

  private setPhase(phase: GamePhase, outcome: EndOutcome): void {
    this.phase = phase;
    this.outcome = outcome;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = phase;
    }
    this.input.setGameplayActive(phase === 'playing');
    this.audio.setPlayingState(phase === 'playing', phase === 'paused');
    this.callbacks.onPhaseChange(phase, outcome);
    this.emitHud();
  }

  private showSubtitle(speaker: 'shivaji' | 'mavla' | 'system', key: string, durationSec: number): void {
    this.subtitleSpeaker = speaker;
    this.subtitleKey = key;
    this.subtitleTimer = durationSec;
  }

  public setMavlaRole(roleId: MavlaRoleId): void {
    const spec = getMavlaRoleSpec(roleId);
    this.mavlaRole = spec.id;
    this.maxHp = Math.max(70, 100 + spec.hpBonus);
    this.maxStamina = Math.max(80, 100 + spec.staminaBonus);
    this.moveSpeedMultiplier = spec.speedMultiplier;
    this.hp = Math.min(this.hp, this.maxHp);
    this.stamina = Math.min(this.stamina, this.maxStamina);
    this.emitHud();
  }

  public startGame(): void {
    this.audio.unlock();
    this.input.clearAll();
    this.clearEnemies();

    // Reset player standing in open courtyard facing Maha Darwaza (+Z)
    this.px = 0;
    this.pz = -6.5;
    this.py = getTerrainHeight(this.px, this.pz);
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.pyaw = 0;
    this.camYaw = 0;
    this.camPitch = 0.07;
    this.camDist = 5.0;
    this.updateCamera(0.016, true);
    this.grounded = true;
    this.coyoteTimer = 0;
    this.hp = this.maxHp;
    this.ghostHp = this.maxHp;
    this.stamina = this.maxStamina;
    this.action = 'idle';
    this.actionTimer = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.blockElapsed = 0;
    this.hitFlashTimer = 0;
    this.squashX = 1;
    this.squashY = 1;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.elapsedSec = 0;
    this.wave = 1;
    this.baseKillScore = 0;
    this.hitsLanded = 0;
    this.parries = 0;
    this.damageTaken = 0;
    this.lowHpWarned = false;
    this.pendingOutcome = null;
    this.endBeatTimer = 0;
    this.attackHitIds.clear();

    this.spawnWave(1);
    this.setPhase('playing', null);
    this.showSubtitle('shivaji', 'opening', 5.5);
  }

  public returnToTitle(): void {
    this.input.clearAll();
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.setPhase('title', null);
  }

  public setPaused(paused: boolean): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    if (paused) {
      this.input.clearAll();
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      this.setPhase('paused', null);
    } else {
      this.input.clearAll();
      this.setPhase('playing', null);
    }
  }

  private clearEnemies(): void {
    for (const e of this.enemies) {
      e.rig.dispose();
    }
    this.enemies = [];
  }

  private spawnWave(waveNum: number): void {
    const specs: Array<{ archetype: EnemyArchetype; x: number; z: number }> =
      waveNum === 1
        ? [
            { archetype: 'swordsman', x: -5.2, z: 9.2 },
            { archetype: 'swordsman', x: 5.5, z: 10.6 },
            { archetype: 'spearman', x: 0.4, z: 14.5 },
          ]
        : [
            { archetype: 'shieldbearer', x: 0, z: 16.5 },
            { archetype: 'swordsman', x: -8.5, z: 12.2 },
            { archetype: 'swordsman', x: 8.5, z: 12.2 },
            { archetype: 'spearman', x: 11.2, z: 6.5 },
          ];

    specs.forEach((s, idx) => {
      const cfg = ENEMY_CONFIGS[s.archetype];
      const id = waveNum * 100 + idx;
      const rig = createEnemyRig(this.scene, this.materials, s.archetype, id);
      const ey = getTerrainHeight(s.x, s.z);
      rig.root.position.set(s.x, ey, s.z);
      this.enemies.push({
        id,
        archetype: s.archetype,
        rig,
        x: s.x,
        y: ey,
        z: s.z,
        vx: 0,
        vz: 0,
        yaw: Math.PI,
        hp: cfg.maxHp,
        maxHp: cfg.maxHp,
        state: 'approach',
        stateTimer: 0,
        strafeSign: idx % 2 === 0 ? 1 : -1,
        hasToken: false,
        hitFlashTimer: 0,
        koTimer: 0,
        walkPhase: idx * 1.4,
        strikeFired: false,
      });
    });
  }

  private tick = () => {
    if (this.disposed) return;
    const rawDt = this.engine.getDeltaTime() * 0.001;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsSamples.push(1 / Math.max(rawDt, 0.001));
    if (this.fpsSamples.length > 20) this.fpsSamples.shift();
    this.fpsEstimate = Math.round(
      this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length
    );

    // Hitstop pauses gameplay sim while rendering, hit flashes & camera shake continue
    if (this.phase === 'playing') {
      this.worldTime += dt;
      this.weatherRig.update(dt, this.worldTime, this.px, this.pz);
      this.envRig.update(this.worldTime, dt, this.weatherRig.getWindVector());
      this.particles.update(dt);
      this.updateAmbientEmbers(dt);
      this.updateShivajiAi(dt);

      if (this.pendingOutcome) {
        this.endBeatTimer -= dt;
        this.updateHitFlashes(dt);
        this.updateCamera(dt, false);
        if (this.endBeatTimer <= 0) {
          this.finalizeOutcome(this.pendingOutcome);
          this.pendingOutcome = null;
        }
      } else if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        this.updateHitFlashes(dt);
        this.updateCamera(dt, false);
      } else {
        this.elapsedSec += dt;
        if (this.subtitleTimer > 0) {
          this.subtitleTimer -= dt;
          if (this.subtitleTimer <= 0) {
            this.subtitleKey = null;
            this.subtitleSpeaker = null;
          }
        }
        this.shivajiInteractCooldown = Math.max(0, this.shivajiInteractCooldown - dt);
        this.updatePlayer(dt);
        this.updateEnemies(dt);
        this.updateHitFlashes(dt);
        this.updateCamera(dt, false);
        this.checkWaveOrVictory();
      }
    } else if (this.phase === 'title') {
      this.worldTime += dt;
      this.weatherRig.update(dt, this.worldTime, this.px, this.pz);
      this.envRig.update(this.worldTime, dt, this.weatherRig.getWindVector());
      this.particles.update(dt);
      this.updateAmbientEmbers(dt);
      this.updateShivajiAi(dt);
      this.updateTitleCamera(dt);
    }

    this.scene.render();

    this.hudThrottleTimer += dt;
    if (this.hudThrottleTimer >= 0.085) {
      this.hudThrottleTimer = 0;
      this.emitHud();
    }
  };

  private updateAmbientEmbers(dt: number): void {
    this.emberTimer += dt;
    if (this.emberTimer >= 0.35) {
      this.emberTimer = 0;
      const side = Math.random() < 0.5 ? -1 : 1;
      this.particles.emit('ember', side * 12.3, 2.75, 7.1, 1);
    }
  }

  private updateTitleCamera(_dt: number): void {
    // Smooth live cinematic flyover framing Maha Darwaza, waving Bhagwa Zenda & sky horizon
    const angle = this.worldTime * 0.14;
    const tx = 7.5 + Math.sin(angle) * 11.5;
    const tz = -15.5 + Math.cos(angle * 0.7) * 5.0;
    this.camera.position.set(tx, 6.2 + Math.sin(angle * 1.3) * 0.8, tz);
    this.camera.setTarget(new Vector3(-3.5, 5.4, 14.0));
  }

  private updateShivajiAi(dt: number): void {
    // Dignified independent AI posture: calm breathing & tactical head tracking
    const breath = Math.sin(this.worldTime * 1.65) * 0.025;
    this.shivajiRig.bodyPivot.position.y = breath;
    const aliveEnemy = this.enemies.find((e) => e.state !== 'ko');
    const lookX = aliveEnemy ? aliveEnemy.x : this.px;
    const lookZ = aliveEnemy ? aliveEnemy.z : this.pz;
    const targetHeadYaw = Math.atan2(
      lookX - SHIVAJI_TERRACE_POS.x,
      lookZ - SHIVAJI_TERRACE_POS.z
    );
    const clampedHeadYaw = Math.max(-0.85, Math.min(0.85, normalizeAngleDiff(targetHeadYaw)));
    const damp = expDampFactor(3.5, dt);
    this.shivajiRig.head.rotation.y += (clampedHeadYaw - this.shivajiRig.head.rotation.y) * damp;
    this.shivajiRig.rightArmPivot.rotation.x = -0.22 + Math.sin(this.worldTime * 0.9) * 0.04;
    this.shivajiRig.leftArmPivot.rotation.z = 0.08;
  }

  private updatePlayer(dt: number): void {
    const inp = this.input.sample(dt);
    this.armedSwingDir = inp.armedSwingDir;
    this.isCrouching = inp.crouchHeld && this.grounded && !inp.sprint && this.action !== 'dodge';
    if (this.parryFlashTimer > 0) {
      this.parryFlashTimer = Math.max(0, this.parryFlashTimer - dt);
    }

    // Camera look updates (mouse-look yaw/pitch & wheel zoom)
    const sens = this.settings.mouseSensitivity;
    this.camYaw += inp.cameraDeltaYaw * sens;
    const pitchSign = this.settings.invertY ? -1 : 1;
    this.camPitch = Math.max(
      -0.14,
      Math.min(0.72, this.camPitch + inp.cameraDeltaPitch * sens * pitchSign)
    );
    this.camDist = Math.max(3.4, Math.min(10.5, this.camDist + inp.cameraZoomDelta));

    // Interact with Chhatrapati Shivaji Maharaj AI on terrace
    const distShivaji = Math.hypot(
      this.px - SHIVAJI_TERRACE_POS.x,
      this.pz - SHIVAJI_TERRACE_POS.z
    );
    if (inp.interactPressed && distShivaji < 4.6 && this.shivajiInteractCooldown <= 0) {
      this.shivajiInteractCooldown = 6.0;
      this.showSubtitle('shivaji', 'shivaji_report', 5.2);
      this.audio.playShieldBlock(true);
    }

    // Stamina regen
    const isBlockingAction = this.action === 'block';
    const staminaRegen = isBlockingAction ? 6 : 24;
    if (this.action !== 'dodge' && this.action !== 'attack_active') {
      this.stamina = Math.min(this.maxStamina, this.stamina + staminaRegen * dt);
    }

    // Ghost health bar decay
    if (this.ghostHp > this.hp) {
      this.ghostHp = Math.max(this.hp, this.ghostHp - 36 * dt);
    }

    // Combo decay
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }

    // Camera-relative horizontal movement direction
    const camFwdX = Math.sin(this.camYaw);
    const camFwdZ = Math.cos(this.camYaw);
    const camRightX = Math.cos(this.camYaw);
    const camRightZ = -Math.sin(this.camYaw);
    const moveWorldX = camFwdX * inp.moveZ + camRightX * inp.moveX;
    const moveWorldZ = camFwdZ * inp.moveZ + camRightZ * inp.moveX;
    const moveMag = Math.hypot(moveWorldX, moveWorldZ);

    // State transitions
    this.actionTimer += dt;
    if (this.action === 'stagger') {
      if (this.actionTimer >= 0.34) {
        this.action = 'idle';
        this.actionTimer = 0;
      }
      this.pvx *= Math.exp(-8 * dt);
      this.pvz *= Math.exp(-8 * dt);
    } else if (this.action === 'dodge') {
      this.pvx = this.dodgeDirX * PLAYER_DODGE_SPEED;
      this.pvz = this.dodgeDirZ * PLAYER_DODGE_SPEED;
      if (this.actionTimer >= 0.34) {
        this.action = 'idle';
        this.actionTimer = 0;
      }
    } else if (this.action === 'attack_windup') {
      this.pvx *= Math.exp(-10 * dt);
      this.pvz *= Math.exp(-10 * dt);
      if (this.actionTimer >= 0.12) {
        this.action = 'attack_active';
        this.actionTimer = 0;
        this.attackHitIds.clear();
        this.audio.playSwordSwing();
        // Directional forward combat lunge (thrust lunges deepest)
        const lunge = getDirectionalAttackSpec(this.activeSwingDir).lungeSpeed;
        this.pvx = Math.sin(this.pyaw) * lunge;
        this.pvz = Math.cos(this.pyaw) * lunge;
      }
    } else if (this.action === 'attack_active') {
      this.checkPlayerSwordHits();
      this.pvx *= Math.exp(-8 * dt);
      this.pvz *= Math.exp(-8 * dt);
      if (this.actionTimer >= 0.16) {
        this.action = 'attack_recover';
        this.actionTimer = 0;
      }
    } else if (this.action === 'attack_recover') {
      this.pvx *= Math.exp(-10 * dt);
      this.pvz *= Math.exp(-10 * dt);
      const nextDir = inp.swipeAttackDir ?? inp.armedSwingDir;
      const nextCost = getDirectionalAttackSpec(nextDir).staminaCost;
      if (inp.attackBuffered && this.stamina >= nextCost && this.actionTimer >= 0.1) {
        this.beginPlayerAttack(nextDir);
        this.input.consumeAttackBuffer();
      } else if (this.actionTimer >= 0.22) {
        this.action = 'idle';
        this.actionTimer = 0;
      }
    } else {
      // Free movement / jump / block / attack / dodge states
      const nextDir = inp.swipeAttackDir ?? inp.armedSwingDir;
      const nextCost = getDirectionalAttackSpec(nextDir).staminaCost;
      if (inp.dodgeBuffered && this.stamina >= 22) {
        this.stamina -= 22;
        this.action = 'dodge';
        this.actionTimer = 0;
        this.input.consumeDodgeBuffer();
        if (moveMag > 0.1) {
          this.dodgeDirX = moveWorldX / moveMag;
          this.dodgeDirZ = moveWorldZ / moveMag;
          this.pyaw = Math.atan2(this.dodgeDirX, this.dodgeDirZ);
        } else {
          this.dodgeDirX = Math.sin(this.pyaw);
          this.dodgeDirZ = Math.cos(this.pyaw);
        }
        this.particles.emit('dust', this.px, this.py + 0.12, this.pz, 6);
        this.audio.playSwordSwing();
      } else if (inp.attackBuffered && this.stamina >= nextCost) {
        this.beginPlayerAttack(nextDir);
        this.input.consumeAttackBuffer();
      } else if (inp.blockHeld && this.grounded) {
        if (this.action !== 'block') {
          this.blockElapsed = 0;
        }
        this.blockElapsed += dt;
        this.action = 'block';
        const targetSpeed = PLAYER_WALK_SPEED * 0.45 * this.moveSpeedMultiplier;
        this.pvx = moveWorldX * targetSpeed;
        this.pvz = moveWorldZ * targetSpeed;
        if (moveMag > 0.1) {
          const targetYaw = Math.atan2(moveWorldX, moveWorldZ);
          this.pyaw += normalizeAngleDiff(targetYaw - this.pyaw) * expDampFactor(12, dt);
        } else {
          // Aim Dhal shield squarely toward where the player's mouse is looking
          this.pyaw += normalizeAngleDiff(this.camYaw - this.pyaw) * expDampFactor(14, dt);
        }
      } else {
        this.blockElapsed = 0;
        const baseSpeed = inp.sprint && this.stamina > 8 ? PLAYER_RUN_SPEED : PLAYER_WALK_SPEED;
        const crouchFactor = computeStealthCrouchFactor(this.isCrouching, inp.sprint);
        const speed = baseSpeed * crouchFactor * this.moveSpeedMultiplier;
        if (moveMag > 0.08 && inp.sprint) {
          this.stamina = Math.max(0, this.stamina - 8 * dt);
        }
        this.pvx = moveWorldX * speed;
        this.pvz = moveWorldZ * speed;
        if (moveMag > 0.08) {
          const targetYaw = Math.atan2(moveWorldX, moveWorldZ);
          this.pyaw += normalizeAngleDiff(targetYaw - this.pyaw) * expDampFactor(14, dt);
          this.action = inp.sprint ? 'run' : 'walk';
        } else {
          this.action = 'idle';
        }
      }
    }

    // Coyote time & buffered jump
    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME_SEC;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (inp.jumpBuffered && this.coyoteTimer > 0 && this.action !== 'stagger') {
      this.pvy = PLAYER_JUMP_SPEED;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.squashX = 0.85;
      this.squashY = 1.18;
      this.input.consumeJumpBuffer();
      this.audio.playJump(false);
      this.particles.emit('dust', this.px, this.py + 0.08, this.pz, 4);
    }
    if (!inp.jumpHeld && this.pvy > 2.0) {
      this.pvy *= 0.9; // variable jump cut
    }

    // Integrate & collide
    const nextX = this.px + this.pvx * dt;
    const nextZ = this.pz + this.pvz * dt;
    const col = resolveCircleObstacles(nextX, nextZ, this.py, PLAYER_RADIUS);
    const stepDist = Math.hypot(col.x - this.px, col.z - this.pz);
    this.px = col.x;
    this.pz = col.z;

    if (this.grounded && stepDist > 0.005) {
      this.walkPhase += stepDist * 2.4;
      this.stepDistAccum += stepDist;
      if (this.stepDistAccum >= 1.95) {
        this.stepDistAccum = 0;
        this.audio.playStep();
      }
    }

    const groundY = getTerrainHeight(this.px, this.pz);
    this.pvy -= GRAVITY * dt;
    this.py += this.pvy * dt;
    if (this.py <= groundY) {
      if (!this.grounded && this.pvy < -4.0) {
        this.squashX = 1.22;
        this.squashY = 0.78;
        this.audio.playJump(true);
        this.particles.emit('dust', this.px, groundY + 0.1, this.pz, 5);
      }
      this.py = groundY;
      this.pvy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    // Recover squash/stretch smoothly
    const sqDamp = expDampFactor(12, dt);
    this.squashX += (1 - this.squashX) * sqDamp;
    this.squashY += (1 - this.squashY) * sqDamp;

    this.updatePlayerVisual(dt);
  }

  private beginPlayerAttack(dir?: SwingDirection): void {
    const swingDir = dir ?? this.armedSwingDir;
    const spec = getDirectionalAttackSpec(swingDir);
    this.activeSwingDir = swingDir;
    this.stamina = Math.max(0, this.stamina - spec.staminaCost);
    this.comboStep = (this.comboStep % 3) + 1;
    this.comboResetTimer = 1.15;
    this.action = 'attack_windup';
    this.actionTimer = 0;
    // Softly face nearest enemy in front
    let bestEnemy: EnemyEntity | null = null;
    let bestDist = 4.6;
    for (const e of this.enemies) {
      if (e.state === 'ko') continue;
      const d = Math.hypot(e.x - this.px, e.z - this.pz);
      if (d < bestDist) {
        bestDist = d;
        bestEnemy = e;
      }
    }
    if (bestEnemy) {
      this.pyaw = Math.atan2(bestEnemy.x - this.px, bestEnemy.z - this.pz);
    } else {
      // Strike directly toward mouse-aimed camera yaw when no enemy is within soft-lock range
      this.pyaw = this.camYaw;
    }
  }

  private checkPlayerSwordHits(): void {
    const spec = getDirectionalAttackSpec(this.activeSwingDir);
    const reach = (this.comboStep === 3 ? 2.95 : 2.55) * spec.reachMultiplier;
    const baseDmg = (this.comboStep === 3 ? 34 : this.comboStep === 2 ? 25 : 22) * spec.damageMultiplier;
    const fwdX = Math.sin(this.pyaw);
    const fwdZ = Math.cos(this.pyaw);

    for (const e of this.enemies) {
      if (e.state === 'ko' || this.attackHitIds.has(e.id)) continue;
      const dx = e.x - this.px;
      const dz = e.z - this.pz;
      const dist = Math.hypot(dx, dz);
      if (dist > reach + ENEMY_RADIUS) continue;

      const dot = (dx * fwdX + dz * fwdZ) / Math.max(dist, 0.001);
      if (dot < 0.25) continue;

      this.attackHitIds.add(e.id);
      const cfg = ENEMY_CONFIGS[e.archetype];
      const angleToPlayer = Math.atan2(this.px - e.x, this.pz - e.z);
      const diff = normalizeAngleDiff(angleToPlayer - e.yaw);
      const shieldBlocking =
        cfg.hasShield && (e.state === 'approach' || e.state === 'circle') && Math.abs(diff) < 1.1;
      const shieldFactor = Math.min(1, 0.65 + spec.shieldBreakBonus);

      const result = resolveCombatHit({
        baseDamage: shieldBlocking ? baseDmg * shieldFactor : baseDmg,
        defenderBlocking: shieldBlocking,
        defenderBlockElapsedSec: 0.5,
        defenderDodging: false,
        defenderStamina: 60,
        angleDiffRad: diff,
      });

      e.hp = Math.max(0, e.hp - result.hpDamage);
      e.hitFlashTimer = 0.09;
      this.hitsLanded++;

      const push = result.blocked ? 2.4 : 4.8;
      e.vx += (dx / Math.max(dist, 0.01)) * push;
      e.vz += (dz / Math.max(dist, 0.01)) * push;

      if (result.blocked) {
        this.audio.playShieldBlock(false);
        this.particles.emit('spark', e.x, e.y + 1.35, e.z, 7);
      } else {
        this.audio.playHit(this.comboStep === 3 || e.hp <= 0);
        this.particles.emit('spark', e.x, e.y + 1.35, e.z, 12);
        this.hitstopTimer = this.comboStep === 3 || e.hp <= 0 ? 0.055 : 0.032;
        this.trauma = Math.min(1.0, this.trauma + (e.hp <= 0 ? 0.48 : 0.26));
        if (e.hp > 0 && e.state !== 'windup') {
          e.state = 'stagger';
          e.stateTimer = 0;
          e.hasToken = false;
        }
      }

      if (e.rig.hpBarBg && e.rig.hpBarFill) {
        e.rig.hpBarBg.setEnabled(e.hp > 0 && e.hp < e.maxHp);
        const frac = Math.max(0.02, e.hp / e.maxHp);
        e.rig.hpBarFill.scaling.x = frac;
        e.rig.hpBarFill.position.x = -(1 - frac) * 0.495;
      }

      if (e.hp <= 0) {
        e.state = 'ko';
        e.koTimer = 0;
        e.hasToken = false;
        if (e.rig.telegraphRing) e.rig.telegraphRing.isVisible = false;
        if (e.rig.hpBarBg) e.rig.hpBarBg.setEnabled(false);
        this.baseKillScore += cfg.scoreValue;
      }
    }
  }

  private updateEnemies(dt: number): void {
    let activeTokens = 0;
    for (const e of this.enemies) {
      if (e.hasToken && e.state !== 'ko') activeTokens++;
    }

    for (const e of this.enemies) {
      e.stateTimer += dt;
      if (e.state === 'ko') {
        e.koTimer += dt;
        const fall = Math.min(1, e.koTimer / 0.42);
        e.rig.bodyPivot.rotation.x = -fall * Math.PI * 0.48;
        e.rig.bodyPivot.position.y = -fall * 0.35;
        if (e.koTimer > 1.8) {
          e.rig.root.isVisible = false;
        }
        continue;
      }

      const cfg = ENEMY_CONFIGS[e.archetype];
      const dx = this.px - e.x;
      const dz = this.pz - e.z;
      const dist = Math.hypot(dx, dz);

      const decision = evaluateEnemyAiPolicy({
        archetype: e.archetype,
        state: e.state,
        distanceToPlayer: dist,
        hasAttackToken: e.hasToken,
        stateTimerSec: e.stateTimer,
        strafeSign: e.strafeSign,
      });

      if (decision.requestToken && !e.hasToken && activeTokens < this.maxAttackTokens) {
        e.hasToken = true;
        activeTokens++;
      }
      if (decision.releaseToken && e.hasToken) {
        e.hasToken = false;
        activeTokens = Math.max(0, activeTokens - 1);
      }

      if (decision.nextState !== e.state) {
        e.state = decision.nextState;
        e.stateTimer = 0;
        e.strikeFired = false;
        if (e.state === 'windup') {
          this.audio.playTelegraphCue();
        }
      }

      // Telegraph ground ring during windup
      if (e.rig.telegraphRing) {
        e.rig.telegraphRing.isVisible = e.state === 'windup';
        if (e.state === 'windup') {
          const pulse = 0.85 + Math.sin(e.stateTimer * 22) * 0.18;
          e.rig.telegraphRing.scaling.set(pulse, 1, pulse);
        }
      }

      // Resolve enemy strike against player once during active frames
      if (e.state === 'attack' && !e.strikeFired && decision.dealStrike === false) {
        // Guarded fallback for single-frame strike check
      }
      if ((decision.dealStrike || e.state === 'attack') && !e.strikeFired) {
        e.strikeFired = true;
        this.resolveEnemyStrikeOnPlayer(e, cfg.attackDamage, cfg.attackRange + 0.35);
      }

      // Smooth facing toward player
      const desiredYaw = Math.atan2(dx, dz);
      e.yaw += normalizeAngleDiff(desiredYaw - e.yaw) * expDampFactor(7.5, dt);

      const dirX = dx / Math.max(dist, 0.001);
      const dirZ = dz / Math.max(dist, 0.001);
      const rightX = dirZ;
      const rightZ = -dirX;

      const moveX = dirX * decision.moveForward + rightX * decision.moveStrafe;
      const moveZ = dirZ * decision.moveForward + rightZ * decision.moveStrafe;

      e.vx += (moveX * cfg.moveSpeed - e.vx) * expDampFactor(9, dt);
      e.vz += (moveZ * cfg.moveSpeed - e.vz) * expDampFactor(9, dt);

      // Soft separation between enemies so squads don't stack
      for (const other of this.enemies) {
        if (other.id === e.id || other.state === 'ko') continue;
        const sx = e.x - other.x;
        const sz = e.z - other.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.001 && sd < 1.55) {
          const push = (1.55 - sd) * 3.8;
          e.vx += (sx / sd) * push * dt;
          e.vz += (sz / sd) * push * dt;
        }
      }

      const col = resolveCircleObstacles(e.x + e.vx * dt, e.z + e.vz * dt, e.y, ENEMY_RADIUS);
      const moved = Math.hypot(col.x - e.x, col.z - e.z);
      e.x = col.x;
      e.z = col.z;
      e.y = getTerrainHeight(e.x, e.z);
      e.walkPhase += moved * 2.2;

      this.updateEnemyVisual(e);
    }
  }

  private resolveEnemyStrikeOnPlayer(e: EnemyEntity, baseDmg: number, reach: number): void {
    const dist = Math.hypot(this.px - e.x, this.pz - e.z);
    if (dist > reach) return;

    const angleToEnemy = Math.atan2(e.x - this.px, e.z - this.pz);
    const angleDiff = normalizeAngleDiff(angleToEnemy - this.pyaw);
    const hit = resolveCombatHit({
      baseDamage: baseDmg,
      defenderBlocking: this.action === 'block',
      defenderBlockElapsedSec: this.blockElapsed,
      defenderDodging: this.action === 'dodge',
      defenderStamina: this.stamina,
      angleDiffRad: angleDiff,
    });

    if (hit.evaded) {
      return;
    }

    if (hit.parried) {
      this.parries++;
      this.parryFlashTimer = PARRY_FLASH_DURATION_SEC;
      this.stamina = Math.max(0, this.stamina - hit.staminaCost);
      e.state = 'stagger';
      e.stateTimer = 0;
      e.hasToken = false;
      this.hitstopTimer = 0.068;
      this.trauma = Math.min(1.0, this.trauma + 0.35);
      this.audio.playShieldBlock(true);
      this.particles.emit('parry', (this.px + e.x) * 0.5, this.py + 1.35, (this.pz + e.z) * 0.5, 16);
      return;
    }

    if (hit.blocked) {
      this.stamina = Math.max(0, this.stamina - hit.staminaCost);
      this.hp = Math.max(0, this.hp - hit.hpDamage);
      this.damageTaken += hit.hpDamage;
      this.trauma = Math.min(1.0, this.trauma + 0.16);
      this.audio.playShieldBlock(false);
      this.particles.emit('spark', this.px, this.py + 1.3, this.pz, 6);
    } else {
      this.hp = Math.max(0, this.hp - hit.hpDamage);
      this.damageTaken += hit.hpDamage;
      this.stamina = Math.max(0, this.stamina - hit.staminaCost);
      this.hitFlashTimer = 0.12;
      this.trauma = Math.min(1.0, this.trauma + (hit.guardBroken ? 0.55 : 0.4));
      this.hitstopTimer = 0.04;
      this.action = 'stagger';
      this.actionTimer = 0;
      this.audio.playHit(true);
      this.particles.emit('spark', this.px, this.py + 1.3, this.pz, 10);
    }

    if (this.hp <= 30 && !this.lowHpWarned && this.hp > 0) {
      this.lowHpWarned = true;
      this.showSubtitle('mavla', 'low_hp', 3.5);
    }

    if (this.hp <= 0 && !this.pendingOutcome) {
      this.action = 'ko';
      this.pendingOutcome = 'defeat';
      this.endBeatTimer = 0.65;
      this.showSubtitle('system', 'defeat', 4.0);
    }
  }

  private checkWaveOrVictory(): void {
    if (this.pendingOutcome) return;
    const aliveCount = this.enemies.filter((e) => e.state !== 'ko').length;
    if (aliveCount === 0) {
      if (this.wave === 1) {
        this.wave = 2;
        this.spawnWave(2);
        this.showSubtitle('shivaji', 'wave2', 5.0);
        // Restore a modest rally breath of HP/stamina between waves
        this.hp = Math.min(this.maxHp, this.hp + 20);
        this.stamina = this.maxStamina;
        this.audio.playShieldBlock(true);
      } else {
        this.pendingOutcome = 'victory';
        this.endBeatTimer = 0.55;
        this.showSubtitle('shivaji', 'victory', 5.0);
      }
    }
  }

  private finalizeOutcome(outcome: EndOutcome): void {
    const victory = outcome === 'victory';
    const result = computeMissionScore({
      baseKillScore: this.baseKillScore,
      parries: this.parries,
      damageTaken: this.damageTaken,
      elapsedSec: this.elapsedSec,
      victory,
    });
    if (result.totalScore > this.bestScore) {
      this.bestScore = result.totalScore;
      saveBestScore(this.bestScore);
    }
    this.audio.playOutcomeSting(victory);
    this.setPhase('gameover', outcome);
  }

  private updateHitFlashes(dt: number): void {
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      const on = this.hitFlashTimer > 0;
      this.playerRig.flashMaterials.forEach((m, i) => {
        m.emissiveColor = on ? new Color3(0.95, 0.35, 0.25) : this.playerRig.baseEmissives[i];
      });
    }
    for (const e of this.enemies) {
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        const on = e.hitFlashTimer > 0;
        e.rig.flashMaterials.forEach((m, i) => {
          m.emissiveColor = on ? new Color3(0.95, 0.85, 0.6) : e.rig.baseEmissives[i];
        });
      }
    }
  }

  private updatePlayerVisual(_dt: number): void {
    const r = this.playerRig;
    r.root.position.set(this.px, this.py, this.pz);
    r.root.rotation.y = this.pyaw;
    r.bodyPivot.scaling.set(this.squashX, this.squashY, this.squashX);

    const moving = this.action === 'walk' || this.action === 'run';
    const swingAmp = this.action === 'run' ? 0.68 : 0.44;
    const legSwing = moving && this.grounded ? Math.sin(this.walkPhase) * swingAmp : 0;
    r.leftLegPivot.rotation.x = legSwing;
    r.rightLegPivot.rotation.x = -legSwing;
    const crouchDrop = this.isCrouching ? -0.26 : 0;
    const walkBob = moving && this.grounded ? Math.abs(Math.cos(this.walkPhase)) * (this.isCrouching ? 0.04 : 0.08) : 0;
    r.bodyPivot.position.y = walkBob + crouchDrop;

    // Default pose reset
    r.bodyPivot.rotation.x = this.action === 'ko' ? -Math.PI * 0.48 : this.isCrouching ? 0.24 : 0;
    r.bodyPivot.rotation.z = 0;

    if (this.action === 'dodge') {
      const t = this.actionTimer / 0.34;
      r.bodyPivot.rotation.x = t * Math.PI * 2;
      r.rightArmPivot.rotation.set(-0.6, 0, 0);
      r.leftArmPivot.rotation.set(-0.6, 0, 0);
    } else if (this.action === 'attack_windup') {
      if (this.activeSwingDir === 'overhead') {
        r.rightArmPivot.rotation.set(-2.35, 0.08, -0.06);
        r.bodyPivot.rotation.x = -0.14;
      } else if (this.activeSwingDir === 'thrust') {
        r.rightArmPivot.rotation.set(-0.78, -0.12, 0.08);
        r.bodyPivot.rotation.x = 0.08;
      } else {
        const dir = this.activeSwingDir === 'left' ? -1 : 1;
        r.rightArmPivot.rotation.set(-1.35, dir * 0.9, -0.5 * dir);
      }
      r.leftArmPivot.rotation.set(-0.4, 0.2, 0.2);
    } else if (this.action === 'attack_active') {
      const t = Math.min(1, this.actionTimer / 0.16);
      if (this.activeSwingDir === 'overhead') {
        r.rightArmPivot.rotation.set(-2.2 + t * 2.05, 0.0, 0.04);
        r.bodyPivot.rotation.x = 0.18 * t;
      } else if (this.activeSwingDir === 'thrust') {
        r.rightArmPivot.rotation.set(-1.35, -0.05, 0.02);
        r.bodyPivot.rotation.x = 0.26 * (1 - t * 0.35);
      } else {
        const dir = this.activeSwingDir === 'left' ? -1 : 1;
        r.rightArmPivot.rotation.set(-0.95 + t * 0.5, dir * (0.9 - t * 2.3), 0.35 * dir);
        r.bodyPivot.rotation.z = dir * -0.16;
      }
    } else if (this.action === 'attack_recover') {
      r.rightArmPivot.rotation.set(-0.55, -0.4, 0.1);
    } else if (this.action === 'block') {
      r.leftArmPivot.rotation.set(-1.32, 0.52, 0.36);
      r.rightArmPivot.rotation.set(-0.72, -0.22, 0.18);
    } else {
      // Combat-ready Maratha stance: Talwar angled out clearly on right, Dhal raised on left
      r.rightArmPivot.rotation.set(-0.62 - legSwing * 0.26, -0.22, 0.42);
      r.leftArmPivot.rotation.set(-0.82 + legSwing * 0.24, 0.32, -0.2);
    }
  }

  private updateEnemyVisual(e: EnemyEntity): void {
    const r = e.rig;
    r.root.position.set(e.x, e.y, e.z);
    r.root.rotation.y = e.yaw;
    const speed = Math.hypot(e.vx, e.vz);
    const legSwing = speed > 0.3 ? Math.sin(e.walkPhase) * 0.46 : 0;
    r.leftLegPivot.rotation.x = legSwing;
    r.rightLegPivot.rotation.x = -legSwing;
    r.bodyPivot.position.y = speed > 0.3 ? Math.abs(Math.cos(e.walkPhase)) * 0.06 : 0;

    if (e.state === 'windup') {
      r.rightArmPivot.rotation.set(-1.75, 0.35, -0.3);
      r.bodyPivot.rotation.x = -0.12;
    } else if (e.state === 'attack') {
      r.rightArmPivot.rotation.set(-0.45, -0.45, 0.18);
      r.bodyPivot.rotation.x = 0.2;
    } else if (e.state === 'stagger') {
      r.bodyPivot.rotation.x = -0.22;
      r.rightArmPivot.rotation.set(-0.8, 0.4, 0.5);
    } else {
      r.bodyPivot.rotation.x = 0;
      r.rightArmPivot.rotation.set(-0.32 - legSwing * 0.28, 0, 0.1);
      r.leftArmPivot.rotation.set(e.archetype === 'shieldbearer' ? -1.05 : -0.3, 0.25, 0.2);
    }
  }

  private updateCamera(dt: number, instant: boolean): void {
    const pivotY = this.py + 1.62;
    const backX = -Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const backY = Math.sin(this.camPitch);
    const backZ = -Math.cos(this.camYaw) * Math.cos(this.camPitch);

    // Over-the-right-shoulder offset places Mavla in the left third with unobstructed view ahead
    const shoulderOffset = 0.86;
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);
    const ox = rightX * shoulderOffset;
    const oz = rightZ * shoulderOffset;

    const safeDist = computeSafeCameraDistance(
      this.px + ox,
      pivotY,
      this.pz + oz,
      backX,
      backY,
      backZ,
      this.camDist
    );

    const rawCamX = this.px + ox + backX * safeDist;
    const rawCamZ = this.pz + oz + backZ * safeDist;
    const targetPos = new Vector3(
      rawCamX,
      Math.max(getTerrainHeight(rawCamX, rawCamZ) + 0.85, pivotY + backY * safeDist),
      rawCamZ
    );
    // Look downrange slightly upward so Maha Darwaza bastions & Bhagwa Zenda flags crown the shot
    const targetLook = new Vector3(
      this.px + ox + Math.sin(this.camYaw) * 8.5,
      pivotY + 1.15 - Math.sin(this.camPitch) * 4.5,
      this.pz + oz + Math.cos(this.camYaw) * 8.5
    );

    if (instant) {
      this.camPos.copyFrom(targetPos);
      this.camLook.copyFrom(targetLook);
    } else {
      const k = expDampFactor(11, dt);
      Vector3.LerpToRef(this.camPos, targetPos, k, this.camPos);
      Vector3.LerpToRef(this.camLook, targetLook, k, this.camLook);
    }

    // Decaying trauma^2 impact shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.trauma > 0) {
      const mag = this.trauma * this.trauma * 0.28;
      shakeX = (Math.random() - 0.5) * mag;
      shakeY = (Math.random() - 0.5) * mag;
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    }

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.setTarget(this.camLook);
  }

  private emitHud(): void {
    const aliveEnemies = this.enemies.filter((e) => e.state !== 'ko');
    const scoreRes = computeMissionScore({
      baseKillScore: this.baseKillScore,
      parries: this.parries,
      damageTaken: this.damageTaken,
      elapsedSec: this.elapsedSec,
      victory: this.outcome === 'victory',
    });

    const minimapActors: MinimapActor[] = [
      { x: this.px, z: this.pz, yaw: this.pyaw, kind: 'player', alive: true },
      { x: SHIVAJI_TERRACE_POS.x, z: SHIVAJI_TERRACE_POS.z, kind: 'shivaji', alive: true },
    ];
    for (const e of this.enemies) {
      if (e.state === 'ko') continue;
      minimapActors.push({
        x: e.x,
        z: e.z,
        kind: 'enemy',
        archetype: e.archetype,
        alive: true,
      });
    }

    const distShivaji = Math.hypot(
      this.px - SHIVAJI_TERRACE_POS.x,
      this.pz - SHIVAJI_TERRACE_POS.z
    );

    this.callbacks.onHudUpdate({
      phase: this.phase,
      outcome: this.outcome,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      ghostHp: Math.round(this.ghostHp),
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      isBlocking: this.action === 'block',
      isDodging: this.action === 'dodge',
      comboStep: this.comboStep,
      enemiesRemaining: aliveEnemies.length,
      enemiesTotal: this.enemiesTotal,
      wave: this.wave,
      score: scoreRes.totalScore,
      bestScore: this.bestScore,
      hitsLanded: this.hitsLanded,
      parries: this.parries,
      damageTaken: Math.round(this.damageTaken),
      elapsedSec: this.elapsedSec,
      rank: scoreRes.rank,
      muted: this.settings.muted,
      subtitleKey: this.subtitleKey,
      subtitleSpeaker: this.subtitleSpeaker,
      interactPrompt: this.phase === 'playing' && distShivaji < 4.6,
      lowHpWarning: this.phase === 'playing' && this.hp <= 30 && this.hp > 0,
      fpsEstimate: this.fpsEstimate,
      playerX: this.px,
      playerZ: this.pz,
      playerYaw: this.pyaw,
      camYaw: this.camYaw,
      isAttacking: this.action === 'attack_windup' || this.action === 'attack_active',
      armedSwingDir: this.armedSwingDir,
      activeSwingDir: this.activeSwingDir,
      isParrying: this.parryFlashTimer > 0,
      isCrouching: this.isCrouching,
      pointerLocked: this.input.isPointerLocked(),
      minimapActors,
      mavlaRole: this.mavlaRole,
    });
  }

  private syncInitialFortFlag(): void {
    fetch('/api/forts/war')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { forts?: Array<{ fortId: string; currentController: string }> } | null) => {
        if (this.disposed || !data?.forts) return;
        const shivneri = data.forts.find((f) => f.fortId === 'shivneri');
        if (shivneri) {
          this.flagSystem.setFaction('shivneri_east_burj', shivneri.currentController, false);
        }
      })
      .catch(() => {
        // Offline single-player fallback keeps initial flag safely rendered
      });

    fetch('/api/coop/state')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { buildings?: Array<{ buildingId: string; x: number; z: number; rotationYaw: number; structureType: string; buildProgress: number }> } | null) => {
        if (this.disposed || !data?.buildings) return;
        this.syncCoopBuildings(data.buildings);
      })
      .catch(() => {});
  }

  public syncCoopBuildings(
    list: Array<{ buildingId: string; x: number; z: number; rotationYaw: number; structureType: string; buildProgress: number }>
  ): void {
    if (this.disposed) return;
    const prefix = 'coop_bld_';
    for (const mesh of [...this.scene.meshes]) {
      if (mesh.name.startsWith(prefix)) {
        mesh.dispose();
      }
    }
    for (const b of list) {
      const groundY = getTerrainHeight(b.x, b.z);
      const scaleY = Math.max(0.25, Math.min(1, b.buildProgress / 100));
      const box = MeshBuilder.CreateBox(
        `${prefix}${b.buildingId}`,
        { width: 3.2, height: 2.8 * scaleY, depth: 2.8 },
        this.scene
      );
      box.position.set(b.x, groundY + (2.8 * scaleY) / 2, b.z);
      box.rotation.y = b.rotationYaw || 0;
      const mat = new StandardMaterial(`${prefix}mat_${b.buildingId}`, this.scene);
      mat.diffuseColor =
        b.structureType.includes('vaidya')
          ? new Color3(0.18, 0.48, 0.34)
          : b.structureType.includes('camp')
            ? new Color3(0.78, 0.44, 0.16)
            : b.structureType.includes('well')
              ? new Color3(0.42, 0.46, 0.48)
              : new Color3(0.62, 0.5, 0.36);
      box.material = mat;
    }
  }

  public setHorseMounted(mounted: boolean): void {
    if (this.disposed) return;
    this.playerRig.root.scaling.y = mounted ? 1.24 : 1.0;
  }

  private connectWorldFlagSocket(): void {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    try {
      const socket = new SocketClient({
        onFortFlagSwap: (ev) => {
          if (this.disposed) return;
          if (ev.fortId === 'shivneri') {
            this.flagSystem.setFaction('shivneri_east_burj', ev.newController, true);
          }
        },
        onBuildingChanged: () => {
          if (this.disposed) return;
          fetch('/api/coop/state')
            .then((r) => (r.ok ? r.json() : null))
            .then((d: { buildings?: Array<{ buildingId: string; x: number; z: number; rotationYaw: number; structureType: string; buildProgress: number }> } | null) => {
              if (!this.disposed && d?.buildings) this.syncCoopBuildings(d.buildings);
            })
            .catch(() => {});
        },
      });
      socket.connect({
        roomId: 'shivneri_01',
        displayName: 'Mavla-3D',
        role: 'vanguard',
        isGuest: true,
      });
      this.worldSocket = socket;
    } catch {
      this.worldSocket = null;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.engine.stopRenderLoop(this.tick);
    this.worldSocket?.disconnect();
    this.worldSocket = null;
    this.input.dispose();
    this.audio.dispose();
    this.clearEnemies();
    this.playerRig.dispose();
    this.shivajiRig.dispose();
    this.particles.dispose();
    this.flagSystem.dispose();
    this.weatherRig.dispose();
    this.envRig.dispose();
    this.terrainRig.dispose();
    this.materials.dispose();
    this.shadowGenerator?.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
