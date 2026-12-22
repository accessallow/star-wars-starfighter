import * as THREE from 'three';

const SHARED_SPHERE_PATCH_GEO = new THREE.PlaneGeometry(1, 1, 16, 12);
const AUTOSAVE_STORAGE_KEY = 'sw_world_builder_autosave_v1';

const WORLD_BUILDER_PACK_ASSETS = [
  { id: 'pack:nebula_ribbon', name: 'Nebula Ribbon', path: './assets/world_builder/nebula_filament_ribbon.webp', role: 'sprite', blend: 'additive', aspect: 1, w: 512, h: 512 },
  { id: 'pack:ion_storm', name: 'Ion Storm', path: './assets/world_builder/ion_storm_cloud.webp', role: 'sprite', blend: 'additive', aspect: 1, w: 512, h: 512 },
  { id: 'pack:spiral_galaxy', name: 'Spiral Galaxy FX', path: './assets/world_builder/spiral_galaxy_stamp.webp', role: 'sprite', blend: 'additive', aspect: 1, w: 512, h: 512 },
  { id: 'pack:solar_corona', name: 'Solar Corona', path: './assets/world_builder/solar_corona_flare.webp', role: 'sprite', blend: 'additive', aspect: 1, w: 512, h: 512 },
  { id: 'pack:aurora_curtain', name: 'Aurora Curtain', path: './assets/world_builder/aurora_curtain_stamp.webp', role: 'sprite', blend: 'additive', aspect: 1, w: 512, h: 512 },
  { id: 'pack:binary_suns', name: 'Binary Suns', path: './assets/world_builder/binary_suns_bloom.webp', role: 'sprite', blend: 'additive', aspect: 1, w: 512, h: 512 },
  { id: 'pack:gas_giant', name: 'Gas Giant', path: './assets/world_builder/banded_gas_giant.webp', role: 'sprite', blend: 'normal', aspect: 1, w: 512, h: 512 },
  { id: 'pack:ringed_ice', name: 'Ringed Ice', path: './assets/world_builder/ringed_ice_planet.webp', role: 'sprite', blend: 'normal', aspect: 1, w: 512, h: 512 },
  { id: 'pack:lava_moon', name: 'Lava Moon', path: './assets/world_builder/lava_obsidian_moon.webp', role: 'sprite', blend: 'normal', aspect: 1, w: 512, h: 512 },
  { id: 'pack:ocean_world', name: 'Ocean World', path: './assets/world_builder/ocean_cloud_world.webp', role: 'sprite', blend: 'normal', aspect: 1, w: 512, h: 512 },
  { id: 'pack:ecumenopolis', name: 'Ecumenopolis', path: './assets/world_builder/ecumenopolis_city_planet.webp', role: 'sprite', blend: 'normal', aspect: 1, w: 512, h: 512 },
  { id: 'pack:cloud_sea', name: 'Cloud Sea', path: './assets/world_builder/sunlit_cloud_sea_horizon.webp', role: 'backdrop', blend: 'normal', aspect: 16 / 9, w: 1024, h: 576 },
  { id: 'pack:snowy_ridge', name: 'Snowy Ridge', path: './assets/world_builder/snowy_alpine_ridge.webp', role: 'backdrop', blend: 'normal', aspect: 16 / 9, w: 1024, h: 576 },
  { id: 'pack:volcanic_ridge', name: 'Obsidian Ridge', path: './assets/world_builder/volcanic_obsidian_ridge.webp', role: 'backdrop', blend: 'normal', aspect: 16 / 9, w: 1024, h: 576 },
  { id: 'pack:city_skyline', name: 'City Skyline', path: './assets/world_builder/city_skyline_horizon.webp', role: 'backdrop', blend: 'normal', aspect: 16 / 9, w: 1024, h: 576 },
  { id: 'pack:shipyard_ring', name: 'Shipyard Ring', path: './assets/world_builder/orbital_shipyard_ring.webp', role: 'sprite', blend: 'normal', aspect: 1, w: 512, h: 512 },
  { id: 'pack:shattered_core', name: 'Shattered Core', path: './assets/world_builder/shattered_asteroid_cluster.webp', role: 'sprite', blend: 'normal', aspect: 1, w: 512, h: 512 },
  { id: 'pack:star_destroyers', name: 'Star Destroyers', path: './assets/world_builder/star_destroyer_fleet.webp', role: 'sprite', blend: 'normal', aspect: 16 / 9, w: 1024, h: 576 },
  { id: 'pack:rebel_cruiser', name: 'Rebel Fleet', path: './assets/world_builder/rebel_cruiser_silhouette.webp', role: 'sprite', blend: 'normal', aspect: 16 / 9, w: 1024, h: 576 }
];

const LAYER_VERT = `
  uniform vec2 uAngularSize;
  uniform float uRadius;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    float az = (uv.x - 0.5) * uAngularSize.x;
    float el = (uv.y - 0.5) * uAngularSize.y;
    float cEl = cos(el);
    vec3 spherePos = vec3(cEl * sin(az), sin(el), -cEl * cos(az)) * uRadius;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(spherePos, 1.0);
  }
`;

const LAYER_FRAG = `
  uniform sampler2D uMap;
  uniform vec3 uTint;
  uniform float uOpacity;
  uniform float uFade;
  uniform float uFeather;
  uniform vec2 uFlip;
  varying vec2 vUv;

  void main() {
    vec2 sampleUv = mix(vUv, 1.0 - vUv, step(vec2(0.0), -uFlip));
    vec4 tex = texture2D(uMap, sampleUv);
    float mask = 1.0;
    if (uFeather > 0.002) {
      float f = clamp(uFeather, 0.002, 0.48);
      float mx = smoothstep(0.0, f, vUv.x) * (1.0 - smoothstep(1.0 - f, 1.0, vUv.x));
      float my = smoothstep(0.0, f, vUv.y) * (1.0 - smoothstep(1.0 - f, 1.0, vUv.y));
      mask = mx * my;
    }
    float alpha = tex.a * uOpacity * uFade * mask;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(tex.rgb * uTint, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makeCanvasTex(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const LEGACY_ASSET_REMAP = {
  'builtin:nebula': 'pack:nebula_ribbon',
  'builtin:sun': 'pack:solar_corona',
  'builtin:galaxy': 'pack:spiral_galaxy',
  'builtin:moon': 'pack:lava_moon',
  'builtin:ringed': 'pack:ringed_ice'
};

/**
 * World Builder engine: manages custom image/GIF/procedural sky stamps,
 * curved spherical backdrop & sprite layers, direct canvas drag/resize,
 * Undo/Redo history, and JSON export/import compatible with SECTOR_THEMES.
 */
export class WorldBuilder {
  constructor({ env, camera, collectSkySnapshot, applySkySnapshot, onLayoutChange }) {
    this.env = env;
    this.camera = camera;
    this.collectSkySnapshot = collectSkySnapshot;
    this.applySkySnapshot = applySkySnapshot;
    this.onLayoutChange = onLayoutChange;

    this.builderGroup = new THREE.Group();
    this.env.deepSpaceGroup.add(this.builderGroup);

    this._texLoader = new THREE.TextureLoader();
    this.assets = new Map();
    for (const p of WORLD_BUILDER_PACK_ASSETS) {
      this.assets.set(p.id, {
        id: p.id,
        name: p.name,
        fileName: p.path.split('/').pop(),
        suggestedPath: p.path,
        kind: 'pack',
        defaultRole: p.role,
        defaultBlend: p.blend,
        aspect: p.aspect,
        width: p.w,
        height: p.h,
        thumbUrl: p.path,
        texture: null,
        disposeAnimated: null
      });
    }

    this.layers = [];
    this.selectedId = null;
    this.activeTab = 'sky'; // 'sky' | 'builder'
    this.assetDockVisible = false;
    this.addRole = 'sprite'; // 'sprite' | 'backdrop'
    this.nextAssetNum = 1;
    this.nextLayerNum = 1;
    this.warpFade = 1.0;

    this.undoStack = [];
    this.redoStack = [];

    this._dragState = null;
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._invGroupQuat = new THREE.Quaternion();
    this._invLayerQuat = new THREE.Quaternion();
    this._localDir = new THREE.Vector3();
    this._groupDir = new THREE.Vector3();

    this._selectionFrame = this._createSelectionFrame();
    this.builderGroup.add(this._selectionFrame);

    this._bindUI();
    this._renderAssetTray();
    this._renderLayerList();
    this._renderInspector();
    this._loadAutosaveIfPresent();
  }

  _createSelectionFrame() {
    const pts = [];
    for (let i = 0; i < 12; i++) pts.push(new THREE.Vector3()); // exactly the 12 corner/tick points drawn
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0x3ee6ff,
      transparent: true,
      opacity: 0.9,
      depthTest: false
    });
    const line = new THREE.LineLoop(geo, mat);
    line.renderOrder = 50;
    line.visible = false;
    return line;
  }

  _updateSelectionFrame() {
    const layer = this.getSelectedLayer();
    if (!layer || !layer.visible || this.activeTab !== 'builder') {
      this._selectionFrame.visible = false;
      return;
    }
    const { azRad, elRad } = this._getLayerAngularRad(layer);
    const halfW = azRad * 0.5;
    const halfH = elRad * 0.5;
    const r = layer.depth - 20;
    const pos = this._selectionFrame.geometry.attributes.position;
    const corners = [
      [-halfW, -halfH], [-halfW * 0.33, -halfH], [halfW * 0.33, -halfH], [halfW, -halfH],
      [halfW, -halfH * 0.33], [halfW, halfH * 0.33], [halfW, halfH],
      [halfW * 0.33, halfH], [-halfW * 0.33, halfH], [-halfW, halfH],
      [-halfW, halfH * 0.33], [-halfW, -halfH * 0.33]
    ];
    // The frame geometry is created with exactly 12 points (it used to have 17, which re-allocated
    // 12 Vector3s every frame and left 5 stray vertices at the origin in the line loop)
    const attr = pos;
    for (let i = 0; i < corners.length; i++) {
      const [az, el] = corners[i];
      const cEl = Math.cos(el);
      attr.setXYZ(i, cEl * Math.sin(az) * r, Math.sin(el) * r, -cEl * Math.cos(az) * r);
    }
    attr.needsUpdate = true;
    this._selectionFrame.rotation.copy(layer.mesh.rotation);
    this._selectionFrame.visible = true;
  }

  _getLayerAngularRad(layer) {
    const asset = this.assets.get(layer.assetId);
    const aspect = asset ? Math.max(0.2, Math.min(5, asset.aspect)) : 1;
    const heightRad = THREE.MathUtils.degToRad(layer.size);
    return {
      azRad: Math.min(Math.PI * 1.85, heightRad * aspect),
      elRad: Math.min(Math.PI * 0.92, heightRad)
    };
  }

  isBuilderTabActive() {
    return this.activeTab === 'builder';
  }

  setActiveTab(tab) {
    this.activeTab = tab === 'builder' ? 'builder' : 'sky';
    document.querySelectorAll('[data-sim-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.simTab === this.activeTab);
    });
    document.getElementById('sim-tab-sky')?.classList.toggle('hidden', this.activeTab !== 'sky');
    document.getElementById('sim-tab-builder')?.classList.toggle('hidden', this.activeTab !== 'builder');
    if (this.activeTab === 'builder' && !this.assetDockVisible) {
      this.setAssetDockVisible(true);
    } else if (this.activeTab !== 'builder' && this.assetDockVisible) {
      this.setAssetDockVisible(false);
    }
    this._updateSelectionFrame();
  }

  setAssetDockVisible(visible) {
    this.assetDockVisible = Boolean(visible);
    document.getElementById('wb-asset-dock')?.classList.toggle('hidden', !this.assetDockVisible);
    document.getElementById('sim-assets-btn')?.classList.toggle('active', this.assetDockVisible);
    this.onLayoutChange?.();
  }

  toggleAssetDock() {
    this.setAssetDockVisible(!this.assetDockVisible);
  }

  getSelectedLayer() {
    return this.layers.find((l) => l.id === this.selectedId) || null;
  }

  _snapshotState() {
    return {
      worldName: this.worldNameInput?.value || 'Custom World',
      selectedId: this.selectedId,
      layers: this.layers.map((l) => ({
        id: l.id,
        name: l.name,
        assetId: l.assetId,
        role: l.role,
        yaw: l.yaw,
        pitch: l.pitch,
        size: l.size,
        roll: l.roll,
        depth: l.depth,
        blend: l.blend,
        tint: l.tint,
        opacity: l.opacity,
        feather: l.feather,
        flipX: l.flipX,
        flipY: l.flipY,
        spin: l.spin,
        visible: l.visible
      }))
    };
  }

  _pushUndo() {
    this.undoStack.push(JSON.stringify(this._snapshotState()));
    if (this.undoStack.length > 35) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo() {
    if (this.undoStack.length === 0) return;
    this.redoStack.push(JSON.stringify(this._snapshotState()));
    const prev = JSON.parse(this.undoStack.pop());
    this._restoreSnapshot(prev);
  }

  redo() {
    if (this.redoStack.length === 0) return;
    this.undoStack.push(JSON.stringify(this._snapshotState()));
    const next = JSON.parse(this.redoStack.pop());
    this._restoreSnapshot(next);
  }

  _restoreSnapshot(snap) {
    this._clearLayerMeshes();
    this.layers = [];
    if (this.worldNameInput && snap.worldName) {
      this.worldNameInput.value = snap.worldName;
    }
    for (const data of snap.layers || []) {
      this._createLayerFromData(data);
    }
    this.selectedId = this.layers.some((l) => l.id === snap.selectedId)
      ? snap.selectedId
      : (this.layers[this.layers.length - 1]?.id || null);
    this._syncAllMeshes();
    this._renderLayerList();
    this._renderInspector();
    this._saveAutosave();
  }

  _clearLayerMeshes() {
    for (const l of this.layers) {
      this.builderGroup.remove(l.mesh);
      l.mat.dispose();
    }
  }

  _ensureAssetTexture(asset) {
    if (!asset.texture && asset.kind === 'pack') {
      const tex = this._texLoader.load(asset.suggestedPath, (loaded) => {
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.minFilter = THREE.LinearMipmapLinearFilter;
        loaded.magFilter = THREE.LinearFilter;
        loaded.needsUpdate = true;
      });
      tex.colorSpace = THREE.SRGBColorSpace;
      asset.texture = tex;
    }
    return asset.texture;
  }

  _createLayerFromData(data) {
    const resolvedId = LEGACY_ASSET_REMAP[data.assetId] || data.assetId;
    const asset = this.assets.get(resolvedId) || this.assets.get('pack:nebula_ribbon');
    const tex = this._ensureAssetTexture(asset);
    const isAdd = data.blend === 'additive';
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex },
        uTint: { value: new THREE.Color(data.tint || '#ffffff') },
        uOpacity: { value: data.opacity ?? 1.0 },
        uFade: { value: this.warpFade },
        uFeather: { value: data.feather ?? (data.role === 'backdrop' ? 0.14 : 0.0) },
        uFlip: { value: new THREE.Vector2(data.flipX ? -1 : 1, data.flipY ? -1 : 1) },
        uAngularSize: { value: new THREE.Vector2(0.5, 0.5) },
        uRadius: { value: data.depth ?? 7600 }
      },
      vertexShader: LAYER_VERT,
      fragmentShader: LAYER_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: isAdd ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: false
    });
    const mesh = new THREE.Mesh(SHARED_SPHERE_PATCH_GEO, mat);
    mesh.rotation.order = 'YXZ';
    mesh.frustumCulled = false;
    this.builderGroup.add(mesh);

    const layer = {
      id: data.id || `layer_${this.nextLayerNum++}`,
      name: data.name || asset.name,
      assetId: asset.id,
      role: data.role || 'sprite',
      yaw: data.yaw ?? 0,
      pitch: data.pitch ?? 0,
      size: data.size ?? (data.role === 'backdrop' ? 56 : 20),
      roll: data.roll ?? 0,
      depth: data.depth ?? (data.role === 'backdrop' ? 7800 : 7000),
      blend: data.blend || 'normal',
      tint: data.tint || '#ffffff',
      opacity: data.opacity ?? 1.0,
      feather: data.feather ?? (data.role === 'backdrop' ? 0.14 : 0.0),
      flipX: Boolean(data.flipX),
      flipY: Boolean(data.flipY),
      spin: data.spin ?? 0,
      visible: data.visible !== false,
      mesh,
      mat
    };
    this.layers.push(layer);
    return layer;
  }

  _syncLayerMesh(layer, index) {
    const asset = this.assets.get(layer.assetId);
    if (asset && layer.mat.uniforms.uMap.value !== asset.texture) {
      layer.mat.uniforms.uMap.value = asset.texture;
    }
    const { azRad, elRad } = this._getLayerAngularRad(layer);
    const u = layer.mat.uniforms;
    u.uAngularSize.value.set(azRad, elRad);
    u.uRadius.value = layer.depth;
    u.uTint.value.set(layer.tint);
    u.uOpacity.value = layer.opacity;
    u.uFade.value = this.warpFade;
    u.uFeather.value = layer.feather;
    u.uFlip.value.set(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);

    const desiredBlend = layer.blend === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (layer.mat.blending !== desiredBlend) {
      layer.mat.blending = desiredBlend;
      layer.mat.needsUpdate = true;
    }

    layer.mesh.visible = layer.visible;
    layer.mesh.rotation.set(
      THREE.MathUtils.degToRad(layer.pitch),
      THREE.MathUtils.degToRad(layer.yaw),
      THREE.MathUtils.degToRad(layer.roll),
      'YXZ'
    );
    // Keep backdrops behind starfield (-17), additive nebulae behind stars (-12), and solid planets above distant stars (-3)
    const baseOrder = layer.role === 'backdrop' ? -17 : (layer.blend === 'additive' ? -12 : -3);
    layer.mesh.renderOrder = baseOrder + index * 0.01;
  }

  _syncAllMeshes() {
    this.layers.forEach((l, idx) => this._syncLayerMesh(l, idx));
    this._updateSelectionFrame();
    const countBadge = document.getElementById('wb-layer-count');
    if (countBadge) countBadge.textContent = String(this.layers.length);
  }

  _getCurrentLookAnglesDeg() {
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const yaw = THREE.MathUtils.radToDeg(Math.atan2(-dir.x, -dir.z));
    const pitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)));
    return { yaw: Number(yaw.toFixed(1)), pitch: Number(pitch.toFixed(1)) };
  }

  addLayerFromAsset(assetId, roleOverride = null) {
    const asset = this.assets.get(assetId);
    if (!asset) return null;
    this._pushUndo();
    const role = roleOverride || this.addRole || asset.defaultRole || 'sprite';
    const look = this._getCurrentLookAnglesDeg();
    const sameSpotCount = this.layers.filter((l) => Math.abs(l.yaw - look.yaw) < 4 && Math.abs(l.pitch - look.pitch) < 4).length;
    const offset = sameSpotCount * 6;
    const layer = this._createLayerFromData({
      name: `${asset.name} ${this.layers.length + 1}`,
      assetId: asset.id,
      role,
      yaw: ((look.yaw + offset + 180) % 360) - 180,
      pitch: THREE.MathUtils.clamp(look.pitch + (sameSpotCount % 2 === 0 ? 0 : 4), -80, 80),
      size: role === 'backdrop' ? 54 : 22,
      roll: 0,
      depth: role === 'backdrop' ? 7800 : 6800,
      blend: role === 'backdrop' ? 'normal' : (asset.defaultBlend || 'normal'),
      tint: '#ffffff',
      opacity: 1.0,
      feather: role === 'backdrop' ? 0.14 : 0.0,
      flipX: false,
      flipY: false,
      spin: 0
    });
    this.selectedId = layer.id;
    this._syncAllMeshes();
    this._renderLayerList();
    this._renderInspector();
    this._saveAutosave();
    return layer;
  }

  duplicateSelected() {
    const src = this.getSelectedLayer();
    if (!src) return;
    this._pushUndo();
    const copy = this._createLayerFromData({
      name: `${src.name} Copy`,
      assetId: src.assetId,
      role: src.role,
      yaw: ((src.yaw + 10 + 180) % 360) - 180,
      pitch: THREE.MathUtils.clamp(src.pitch + 4, -85, 85),
      size: src.size,
      roll: src.roll,
      depth: src.depth,
      blend: src.blend,
      tint: src.tint,
      opacity: src.opacity,
      feather: src.feather,
      flipX: src.flipX,
      flipY: src.flipY,
      spin: src.spin,
      visible: true
    });
    this.selectedId = copy.id;
    this._syncAllMeshes();
    this._renderLayerList();
    this._renderInspector();
    this._saveAutosave();
  }

  deleteSelected() {
    const idx = this.layers.findIndex((l) => l.id === this.selectedId);
    if (idx === -1) return;
    this._pushUndo();
    const [removed] = this.layers.splice(idx, 1);
    this.builderGroup.remove(removed.mesh);
    removed.mat.dispose();
    this.selectedId = this.layers[Math.min(idx, this.layers.length - 1)]?.id || null;
    this._syncAllMeshes();
    this._renderLayerList();
    this._renderInspector();
    this._saveAutosave();
  }

  moveLayerOrder(id, delta) {
    const idx = this.layers.findIndex((l) => l.id === id);
    const nextIdx = idx + delta;
    if (idx === -1 || nextIdx < 0 || nextIdx >= this.layers.length) return;
    this._pushUndo();
    const [item] = this.layers.splice(idx, 1);
    this.layers.splice(nextIdx, 0, item);
    this._syncAllMeshes();
    this._renderLayerList();
    this._saveAutosave();
  }

  clearAllLayers() {
    if (this.layers.length === 0) return;
    this._pushUndo();
    this._clearLayerMeshes();
    this.layers = [];
    this.selectedId = null;
    this._syncAllMeshes();
    this._renderLayerList();
    this._renderInspector();
    this._saveAutosave();
  }

  async addImageFiles(fileList) {
    let lastAssetId = null;
    for (const file of fileList) {
      if (!file.type.startsWith('image/')) continue;
      const asset = await this._loadAssetFromFile(file);
      if (asset) {
        this.assets.set(asset.id, asset);
        lastAssetId = asset.id;
      }
    }
    this._renderAssetTray();
    if (lastAssetId) {
      this.setActiveTab('builder');
      this.addLayerFromAsset(lastAssetId);
    }
  }

  async _loadAssetFromFile(file) {
    const assetId = `custom_${this.nextAssetNum++}`;
    const safeName = file.name.replace(/\.[^.]+$/, '').slice(0, 26) || assetId;
    const url = URL.createObjectURL(file);

    // Animated GIF decoder path when supported in Chromium
    if (file.type === 'image/gif' && typeof window.ImageDecoder === 'function') {
      try {
        const buf = await file.arrayBuffer();
        const decoder = new window.ImageDecoder({ data: buf, type: 'image/gif' });
        await decoder.tracks.ready;
        const track = decoder.tracks.selectedTrack;
        if (track && track.frameCount > 1) {
          const first = await decoder.decode({ frameIndex: 0 });
          const w = first.image.displayWidth;
          const h = first.image.displayHeight;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(first.image, 0, 0);
          first.image.close();

          const tex = makeCanvasTex(canvas);
          let frameIdx = 0;
          let disposed = false;
          let timer = null;
          const stepGif = async () => {
            if (disposed) return;
            // Only decode + re-upload frames while a visible layer actually shows this GIF
            const inUse = this.layers.some((l) => l.assetId === assetId && l.visible);
            if (!inUse) {
              timer = setTimeout(stepGif, 250);
              return;
            }
            if (!document.hidden) {
              try {
                frameIdx = (frameIdx + 1) % track.frameCount;
                const decoded = await decoder.decode({ frameIndex: frameIdx });
                ctx.clearRect(0, 0, w, h);
                ctx.drawImage(decoded.image, 0, 0);
                decoded.image.close();
                tex.needsUpdate = true;
              } catch {
                // ignore occasional decode hiccup
              }
            }
            timer = setTimeout(stepGif, 75);
          };
          timer = setTimeout(stepGif, 75);

          return {
            id: assetId,
            name: safeName,
            fileName: file.name,
            suggestedPath: `./assets/backgrounds/${file.name}`,
            kind: 'upload-gif',
            defaultRole: this.addRole,
            defaultBlend: 'normal',
            aspect: w / Math.max(1, h),
            width: w,
            height: h,
            thumbUrl: url,
            texture: tex,
            disposeAnimated: () => {
              disposed = true;
              clearTimeout(timer);
              decoder.close();
            }
          };
        }
        decoder.close();
      } catch {
        // Fall through to standard static image decode
      }
    }

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        resolve({
          id: assetId,
          name: safeName,
          fileName: file.name,
          suggestedPath: `./assets/backgrounds/${file.name}`,
          kind: 'upload',
          defaultRole: this.addRole,
          defaultBlend: 'normal',
          aspect: img.naturalWidth / Math.max(1, img.naturalHeight),
          width: img.naturalWidth,
          height: img.naturalHeight,
          thumbUrl: url,
          texture: tex,
          disposeAnimated: null
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  _clientToNdc(e) {
    this._ndc.x = (e.clientX / window.innerWidth) * 2 - 1;
    this._ndc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  }

  _rayDirInBuilderGroup(e) {
    this._clientToNdc(e);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    this._invGroupQuat.copy(this.builderGroup.getWorldQuaternion(this._invGroupQuat)).invert();
    return this._groupDir.copy(this._raycaster.ray.direction).applyQuaternion(this._invGroupQuat).normalize();
  }

  _pickLayerAtEvent(e) {
    this._clientToNdc(e);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const rayWorld = this._raycaster.ray.direction;

    let best = null;
    let bestOrder = -Infinity;
    for (const layer of this.layers) {
      if (!layer.visible) continue;
      layer.mesh.updateWorldMatrix(true, false);
      layer.mesh.getWorldQuaternion(this._invLayerQuat).invert();
      this._localDir.copy(rayWorld).applyQuaternion(this._invLayerQuat).normalize();
      if (this._localDir.z > 0) continue; // behind layer hemisphere
      const az = Math.atan2(this._localDir.x, -this._localDir.z);
      const el = Math.asin(THREE.MathUtils.clamp(this._localDir.y, -1, 1));
      const { azRad, elRad } = this._getLayerAngularRad(layer);
      if (Math.abs(az) <= azRad * 0.52 && Math.abs(el) <= elRad * 0.52) {
        if (layer.mesh.renderOrder >= bestOrder) {
          bestOrder = layer.mesh.renderOrder;
          best = layer;
        }
      }
    }
    return best;
  }

  handlePointerDown(e) {
    if (this.activeTab !== 'builder' || e.button !== 0) return false;
    const hit = this._pickLayerAtEvent(e);
    if (!hit) {
      if (this.selectedId) {
        this.selectedId = null;
        this._updateSelectionFrame();
        this._renderLayerList();
        this._renderInspector();
      }
      return false;
    }

    this._pushUndo();
    this.selectedId = hit.id;
    const rayDir = this._rayDirInBuilderGroup(e);
    const rayYaw = THREE.MathUtils.radToDeg(Math.atan2(-rayDir.x, -rayDir.z));
    const rayPitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(rayDir.y, -1, 1)));
    this._dragState = {
      layerId: hit.id,
      yawOffset: hit.yaw - rayYaw,
      pitchOffset: hit.pitch - rayPitch
    };
    this._updateSelectionFrame();
    this._renderLayerList();
    this._renderInspector();
    return true;
  }

  handlePointerMove(e) {
    if (!this._dragState) return false;
    const layer = this.layers.find((l) => l.id === this._dragState.layerId);
    if (!layer) return false;
    const rayDir = this._rayDirInBuilderGroup(e);
    const rayYaw = THREE.MathUtils.radToDeg(Math.atan2(-rayDir.x, -rayDir.z));
    const rayPitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(rayDir.y, -1, 1)));
    let yaw = ((rayYaw + this._dragState.yawOffset + 180) % 360 + 360) % 360 - 180;
    const pitch = THREE.MathUtils.clamp(rayPitch + this._dragState.pitchOffset, -85, 85);
    layer.yaw = Number(yaw.toFixed(1));
    layer.pitch = Number(pitch.toFixed(1));
    this._syncLayerMesh(layer, this.layers.indexOf(layer));
    this._updateSelectionFrame();
    this._syncInspectorNumbers();
    return true;
  }

  handlePointerUp() {
    if (!this._dragState) return false;
    this._dragState = null;
    this._saveAutosave();
    return true;
  }

  handleWheel(e) {
    if (this.activeTab !== 'builder') return false;
    const layer = this.getSelectedLayer();
    if (!layer) return false;
    const delta = e.deltaY > 0 ? -1.5 : 1.5;
    layer.size = THREE.MathUtils.clamp(Number((layer.size + delta).toFixed(1)), 2, 145);
    this._syncLayerMesh(layer, this.layers.indexOf(layer));
    this._updateSelectionFrame();
    this._syncInspectorNumbers();
    this._saveAutosave();
    return true;
  }

  setFade(alpha) {
    this.warpFade = THREE.MathUtils.clamp(alpha, 0, 1);
    for (const layer of this.layers) {
      layer.mat.uniforms.uFade.value = this.warpFade;
    }
  }

  update(dt) {
    let anySpun = false;
    for (let i = 0; i < this.layers.length; i++) {
      const l = this.layers[i];
      if (Math.abs(l.spin) > 0.01 && l.visible) {
        l.roll = ((l.roll + l.spin * dt + 180) % 360 + 360) % 360 - 180;
        l.mesh.rotation.z = THREE.MathUtils.degToRad(l.roll);
        if (l.id === this.selectedId) anySpun = true;
      }
    }
    if (anySpun) this._updateSelectionFrame();
  }

  buildExportPayload() {
    const rawName = (this.worldNameInput?.value || 'Custom World').trim();
    const id = rawName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'custom_world';
    const sky = this.collectSkySnapshot();

    const usedAssets = new Map();
    for (const l of this.layers) {
      const asset = this.assets.get(l.assetId);
      if (asset && !usedAssets.has(asset.id)) {
        usedAssets.set(asset.id, {
          assetId: asset.id,
          name: asset.name,
          fileName: asset.fileName,
          suggestedPath: asset.suggestedPath,
          kind: asset.kind,
          aspect: Number(asset.aspect.toFixed(3))
        });
      }
    }

    return {
      schema: 'sw-rogue-world-v1',
      id,
      name: rawName.toUpperCase(),
      atmosphere: Boolean(sky.atmosphere),
      sky,
      assets: Array.from(usedAssets.values()),
      layers: this.layers.map((l) => ({
        name: l.name,
        assetId: l.assetId,
        role: l.role,
        yaw: Number(l.yaw.toFixed(1)),
        pitch: Number(l.pitch.toFixed(1)),
        size: Number(l.size.toFixed(1)),
        roll: Number(l.roll.toFixed(1)),
        depth: l.depth,
        blend: l.blend,
        tint: l.tint,
        opacity: Number(l.opacity.toFixed(2)),
        feather: Number(l.feather.toFixed(2)),
        flipX: Boolean(l.flipX),
        flipY: Boolean(l.flipY),
        spin: Number(l.spin.toFixed(1)),
        visible: Boolean(l.visible)
      }))
    };
  }

  importWorldPayload(payload) {
    if (!payload || typeof payload !== 'object') return false;
    this._pushUndo();
    if (payload.name && this.worldNameInput) {
      this.worldNameInput.value = payload.name;
    }
    if (payload.sky) {
      this.applySkySnapshot(payload.sky);
    }
    this._clearLayerMeshes();
    this.layers = [];
    for (const l of payload.layers || []) {
      const mapped = { ...l };
      if (LEGACY_ASSET_REMAP[mapped.assetId]) {
        mapped.assetId = LEGACY_ASSET_REMAP[mapped.assetId];
      }
      if (!this.assets.has(mapped.assetId)) {
        const match = Array.from(this.assets.values()).find((a) => a.fileName === l.fileName || a.name === l.name);
        mapped.assetId = match ? match.id : 'pack:nebula_ribbon';
      }
      this._createLayerFromData(mapped);
    }
    this.selectedId = this.layers[this.layers.length - 1]?.id || null;
    this._syncAllMeshes();
    this._renderLayerList();
    this._renderInspector();
    this._saveAutosave();
    return true;
  }

  /** Debounced: wheel/drag/slider edits fire this many times per second; serialise at most every 300 ms. */
  _saveAutosave() {
    if (!this._autosaveFlushBound) {
      this._autosaveFlushBound = () => this._flushAutosave();
      window.addEventListener('pagehide', this._autosaveFlushBound);
    }
    this._autosavePending = true;
    clearTimeout(this._autosaveTimer);
    this._autosaveTimer = setTimeout(this._autosaveFlushBound, 300);
  }

  _flushAutosave() {
    clearTimeout(this._autosaveTimer);
    if (!this._autosavePending) return;
    this._autosavePending = false;
    try {
      localStorage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify(this._snapshotState()));
    } catch {
      // Ignore quota errors
    }
  }

  _loadAutosaveIfPresent() {
    try {
      const raw = localStorage.getItem(AUTOSAVE_STORAGE_KEY);
      if (!raw) return;
      const snap = JSON.parse(raw);
      if (snap && Array.isArray(snap.layers) && snap.layers.length > 0) {
        this._restoreSnapshot(snap);
      }
    } catch {
      // Ignore malformed autosave
    }
  }

  _bindUI() {
    this.worldNameInput = document.getElementById('wb-world-name');

    document.querySelectorAll('[data-sim-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.setActiveTab(btn.dataset.simTab));
    });
    document.getElementById('sim-assets-btn')?.addEventListener('click', () => this.toggleAssetDock());
    document.getElementById('wb-dock-close')?.addEventListener('click', () => this.setAssetDockVisible(false));

    document.querySelectorAll('[data-wb-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.addRole = btn.dataset.wbRole;
        document.querySelectorAll('[data-wb-role]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    const dz = document.getElementById('wb-dropzone');
    const fileInput = document.getElementById('wb-file-input');
    if (dz && fileInput) {
      dz.addEventListener('click', () => fileInput.click());
      dz.addEventListener('dragover', (e) => {
        e.preventDefault();
        dz.classList.add('dragover');
      });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer?.files?.length) this.addImageFiles(e.dataTransfer.files);
      });
      fileInput.addEventListener('change', (e) => {
        if (e.target.files?.length) {
          this.addImageFiles(e.target.files);
          e.target.value = '';
        }
      });
    }

    document.getElementById('wb-blank-space')?.addEventListener('click', () => {
      this.env.backdropDome.material.uniforms.uHasMap.value = 0.0;
      this.applySkySnapshot({
        atmosphere: false,
        renderMode: 2,
        bg: '#02040a',
        brightness: 0.9,
        fogDensity: 0.00008,
        starOpacity: 0.92,
        nebulaIntensity: 0.14
      });
    });

    document.getElementById('wb-blank-atmo')?.addEventListener('click', () => {
      this.env.backdropDome.material.uniforms.uHasMap.value = 0.0;
      this.applySkySnapshot({
        atmosphere: true,
        renderMode: 2,
        bg: '#1c2640',
        brightness: 0.9,
        fogDensity: 0.00006,
        starOpacity: 0.18,
        nebulaIntensity: 0.0,
        cloudDensity: 0.32,
        auroraStrength: 0.0
      });
    });

    document.getElementById('wb-undo-btn')?.addEventListener('click', () => this.undo());
    document.getElementById('wb-redo-btn')?.addEventListener('click', () => this.redo());
    document.getElementById('wb-clear-layers')?.addEventListener('click', () => this.clearAllLayers());

    document.getElementById('wb-export-btn')?.addEventListener('click', () => this._exportWorldFlow());
    const importBtn = document.getElementById('wb-import-btn');
    const importFile = document.getElementById('wb-import-file');
    if (importBtn && importFile) {
      importBtn.addEventListener('click', () => importFile.click());
      importFile.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        f.text().then((txt) => {
          try {
            this.importWorldPayload(JSON.parse(txt));
          } catch {
            // Invalid JSON
          }
          e.target.value = '';
        });
      });
    }

    // Inspector fields
    const bindProp = (id, prop, parseFn = (v) => Number(v)) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const layer = this.getSelectedLayer();
        if (!layer) return;
        layer[prop] = parseFn(el.type === 'checkbox' ? el.checked : el.value);
        this._syncLayerMesh(layer, this.layers.indexOf(layer));
        this._updateSelectionFrame();
        this._syncInspectorNumbers();
      });
      el.addEventListener('change', () => {
        this._renderLayerList();
        this._saveAutosave();
      });
    };

    bindProp('wb-l-name', 'name', (v) => v);
    bindProp('wb-l-role', 'role', (v) => v);
    bindProp('wb-l-blend', 'blend', (v) => v);
    bindProp('wb-l-depth', 'depth', (v) => Number(v));
    bindProp('wb-l-yaw', 'yaw', (v) => Number(v));
    bindProp('wb-l-pitch', 'pitch', (v) => Number(v));
    bindProp('wb-l-size', 'size', (v) => Number(v));
    bindProp('wb-l-roll', 'roll', (v) => Number(v));
    bindProp('wb-l-opacity', 'opacity', (v) => Number(v));
    bindProp('wb-l-feather', 'feather', (v) => Number(v));
    bindProp('wb-l-spin', 'spin', (v) => Number(v));
    bindProp('wb-l-tint', 'tint', (v) => v);
    bindProp('wb-l-flipx', 'flipX', (v) => Boolean(v));
    bindProp('wb-l-flipy', 'flipY', (v) => Boolean(v));

    document.getElementById('wb-l-center')?.addEventListener('click', () => {
      const layer = this.getSelectedLayer();
      if (!layer) return;
      this._pushUndo();
      const look = this._getCurrentLookAnglesDeg();
      layer.yaw = look.yaw;
      layer.pitch = look.pitch;
      this._syncLayerMesh(layer, this.layers.indexOf(layer));
      this._updateSelectionFrame();
      this._syncInspectorNumbers();
      this._saveAutosave();
    });
    document.getElementById('wb-l-dup')?.addEventListener('click', () => this.duplicateSelected());
    document.getElementById('wb-l-del')?.addEventListener('click', () => this.deleteSelected());
  }

  _exportWorldFlow() {
    const payload = this.buildExportPayload();
    const json = JSON.stringify(payload, null, 2);

    // 1. Trigger clean .world.json download
    const blob = new Blob([json], { type: 'application/json' });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = `${payload.id}.world.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);

    // 2. Copy to clipboard + flash status badge
    navigator.clipboard?.writeText(json).catch(() => {});
    const btn = document.getElementById('wb-export-btn');
    if (btn) {
      const prev = btn.textContent;
      btn.textContent = 'EXPORTED + COPIED!';
      setTimeout(() => { btn.textContent = prev; }, 1800);
    }
  }

  _renderAssetTray() {
    const tray = document.getElementById('wb-asset-tray');
    const countEl = document.getElementById('wb-asset-count');
    if (countEl) countEl.textContent = String(this.assets.size);
    if (!tray) return;
    tray.innerHTML = '';
    for (const asset of this.assets.values()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-asset-chip';
      btn.title = `Click to place ${asset.name} in view`;
      const img = document.createElement('img');
      img.src = asset.thumbUrl;
      img.alt = asset.name;
      const lbl = document.createElement('span');
      lbl.textContent = asset.name;
      btn.appendChild(img);
      btn.appendChild(lbl);
      btn.addEventListener('click', () => this.addLayerFromAsset(asset.id));
      tray.appendChild(btn);
    }
  }

  _renderLayerList() {
    const list = document.getElementById('wb-layers-list');
    if (!list) return;
    list.innerHTML = '';
    if (this.layers.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'sim-hint';
      empty.textContent = 'No layers yet. Click any stamp above or drop PNG/JPG/GIF images.';
      list.appendChild(empty);
      return;
    }

    // Show top-most layers first so stacking order feels intuitive
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const l = this.layers[i];
      const row = document.createElement('div');
      row.className = `wb-layer-row${l.id === this.selectedId ? ' selected' : ''}`;
      row.addEventListener('click', () => {
        this.selectedId = l.id;
        this._updateSelectionFrame();
        this._renderLayerList();
        this._renderInspector();
      });

      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = `wb-mini-btn${l.visible ? ' on' : ''}`;
      eyeBtn.textContent = l.visible ? '◉' : '○';
      eyeBtn.title = 'Toggle visibility';
      eyeBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this._pushUndo();
        l.visible = !l.visible;
        this._syncAllMeshes();
        this._renderLayerList();
        this._saveAutosave();
      });

      const tag = document.createElement('span');
      tag.className = 'wb-layer-tag';
      tag.textContent = l.role === 'backdrop' ? 'BG' : 'SP';

      const name = document.createElement('span');
      name.className = 'wb-layer-name';
      name.textContent = l.name;

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'wb-mini-btn';
      upBtn.textContent = '▲';
      upBtn.title = 'Bring forward';
      upBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.moveLayerOrder(l.id, 1);
      });

      const dnBtn = document.createElement('button');
      dnBtn.type = 'button';
      dnBtn.className = 'wb-mini-btn';
      dnBtn.textContent = '▼';
      dnBtn.title = 'Send backward';
      dnBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.moveLayerOrder(l.id, -1);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'wb-mini-btn danger';
      delBtn.textContent = '×';
      delBtn.title = 'Delete layer';
      delBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.selectedId = l.id;
        this.deleteSelected();
      });

      row.append(eyeBtn, tag, name, upBtn, dnBtn, delBtn);
      list.appendChild(row);
    }
  }

  _syncInspectorNumbers() {
    const l = this.getSelectedLayer();
    if (!l) return;
    const setVal = (id, v, txt) => {
      const el = document.getElementById(id);
      if (el) el.value = String(v);
      const valEl = document.getElementById(`${id}-val`);
      if (valEl) valEl.textContent = txt;
    };
    setVal('wb-l-yaw', l.yaw, `${l.yaw.toFixed(0)}°`);
    setVal('wb-l-pitch', l.pitch, `${l.pitch.toFixed(0)}°`);
    setVal('wb-l-size', l.size, `${l.size.toFixed(0)}°`);
    setVal('wb-l-roll', l.roll, `${l.roll.toFixed(0)}°`);
    setVal('wb-l-opacity', l.opacity, l.opacity.toFixed(2));
    setVal('wb-l-feather', l.feather, l.feather.toFixed(2));
    setVal('wb-l-spin', l.spin, `${l.spin.toFixed(0)}°/s`);
  }

  _renderInspector() {
    const box = document.getElementById('wb-inspector');
    const emptyMsg = document.getElementById('wb-inspector-empty');
    const l = this.getSelectedLayer();
    if (!box || !emptyMsg) return;
    box.classList.toggle('hidden', !l);
    emptyMsg.classList.toggle('hidden', Boolean(l));
    if (!l) return;

    document.getElementById('wb-l-name').value = l.name;
    document.getElementById('wb-l-role').value = l.role;
    document.getElementById('wb-l-blend').value = l.blend;
    document.getElementById('wb-l-depth').value = String(l.depth);
    document.getElementById('wb-l-tint').value = l.tint;
    document.getElementById('wb-l-flipx').checked = Boolean(l.flipX);
    document.getElementById('wb-l-flipy').checked = Boolean(l.flipY);
    this._syncInspectorNumbers();
  }
}
