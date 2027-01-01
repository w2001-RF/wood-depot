import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo } from 'react';
import { PROPS, ZONES } from '../../../config/depotLayout';
import { translate } from '../../../i18n';
import { useCatalogStore } from '../../../stores/catalogStore';
import type { QualityLevel } from '../../../types';
import type { DepotWorld } from '../../../utils/depotWorld';
import { CinematicIntro } from '../interactions/CinematicIntro';
import { GuidePath } from '../interactions/GuidePath';
import { PlayerController } from '../interactions/PlayerController';
import type { DepotMaterials } from '../materials/materials';
import { DepotZone } from './DepotZone';
import { Dust, Ground, Lighting } from './Environment';
import { Desk, Forklift, PalletPiles, Truck } from './Props';
import { CantileverRacks, Greenhouse, Trellis } from './Structures';
import { PostEffects } from './PostEffects';
import { Trees } from './Trees';
import { Warehouse } from './Warehouse';
import { Workers } from './Workers';
import { ErodedYards, Flag, Grass, SceneClock } from './Yard';

/**
 * Nothing that casts a shadow ever moves (the crane, the workers, flag and grass cast none), so the shadow map is drawn once and
 * kept: redrawing it every frame nearly doubles the draw calls. Any prop that
 * changes the scene content must be listed in `content`, or its shadow goes stale.
 */
function FrozenShadows({ content }: { content: unknown[] }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, ...content]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export function DepotScene({ world, mats, quality }: { world: DepotWorld; mats: DepotMaterials; quality: QualityLevel }) {
  const byId = useCatalogStore((s) => s.byId);
  const settings = useCatalogStore((s) => s.settings);
  const zones = useMemo(
    () =>
      ZONES.map((z) => ({
        def: z,
        placements: world.placements.filter((p) => p.zone === z.id),
      })).filter((z) => z.placements.length),
    [world],
  );
  const greenhouseEls = useMemo(() => world.elements.filter((e) => e.zone === 'greenhouse'), [world]);
  const trellisEls = useMemo(() => world.elements.filter((e) => e.zone === 'agriculture'), [world]);

  return (
    <>
      <Lighting quality={quality} />
      <SceneClock />
      <Ground mats={mats} />
      <ErodedYards mats={mats} />
      <Grass quality={quality} />
      <Flag mats={mats} quality={quality} position={[6.4, 0, 2.6]} />
      <Trees quality={quality} />
      <Warehouse mats={mats} quality={quality} businessName={settings.businessName} seasonal={settings.seasonalMode} />
      {zones.map(({ def, placements }) => (
        <DepotZone
          key={def.id}
          id={def.id}
          name={translate('fr', `zone.${def.id}` as 'zone.desk')}
          position={[(def.rect.minX + def.rect.maxX) / 2, 0, (def.rect.minZ + def.rect.maxZ) / 2]}
          products={placements}
          byId={byId}
          mats={mats}
          quality={quality}
        />
      ))}
      <Greenhouse elements={greenhouseEls} byId={byId} mats={mats} quality={quality} />
      <Trellis elements={trellisEls} byId={byId} mats={mats} quality={quality} />
      <CantileverRacks byId={byId} mats={mats} quality={quality} />
      <PalletPiles mats={mats} quality={quality} />
      {PROPS.map((p) =>
        p.kind === 'forklift' ? (
          <Forklift key={p.id} p={p} mats={mats} />
        ) : p.kind === 'truck' ? (
          <Truck key={p.id} p={p} mats={mats} quality={quality} loadProduct={byId['madrier']} />
        ) : p.kind === 'desk' ? (
          <Desk key={p.id} p={p} mats={mats} />
        ) : null,
      )}
      <Workers mats={mats} quality={quality} boardProduct={byId['madrier']} />
      <Dust quality={quality} />
      <GuidePath world={world} />
      <PlayerController world={world} />
      <CinematicIntro />
      {quality === 'high' && <PostEffects />}
      <FrozenShadows content={[world, byId, settings, mats, quality]} />
    </>
  );
}
