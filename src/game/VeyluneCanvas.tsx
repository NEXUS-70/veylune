import { useEffect, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import {
  Bloom,
  BrightnessContrast,
  ChromaticAberration,
  EffectComposer,
  HueSaturation,
  Noise,
  Vignette,
} from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import * as THREE from 'three';
import { InfiniteLibrary } from './InfiniteLibrary';
import { AtmosphereEffects } from './AtmosphereEffects';
import { FireV2 } from './FireV2';
import { Jonakis } from './Jonakis';
import { HandCandle } from './HandCandle';
import { Hauntings } from './Hauntings';
import { HornedOnes } from './HornedOnes';
import { InkThings } from './InkThings';
import { HellEvent } from './HellEvent';
import { GlobalFlameClock } from './FlameShader';
import { FloatingLetter } from './FloatingLetter';
import { PlayerController } from './PlayerController';
import { DreadDirectorSystem } from './DreadDirectorSystem';
import { DebugProbe } from './DebugProbe';
import { setRoomToneForArchetype } from '../audio/audioEngine';
import { computeDreadPostParams, getThemeColorGrade } from '../lib/atmosphereGrade';
import { isTimeCapsuleExpired, subscribeCommunityCrossSession } from '../lib/communitySync';
import { getLoreLettersForChunk } from '../lib/lore';
import { getChunkLayout } from '../lib/world';
import {
  fetchBooksNearChunk,
  fetchLettersNearChunk,
  fetchWorldStatesNearChunk,
  supabase,
  type BookRecord,
  type Letter,
  type WorldStateRecord,
} from '../lib/supabase';
import { useVeyluneStore } from '../store/useVeyluneStore';

export default function VeyluneCanvas() {
  const letters = useVeyluneStore((s) => s.letters);
  const secretLetters = useVeyluneStore((s) => s.secretLetters);
  const [cx, cz] = useVeyluneStore((s) => s.currentChunk);
  const currentFloor = useVeyluneStore((s) => s.currentFloor);
  const hovered = useVeyluneStore((s) => s.hoveredInteractable);
  const debugOverlayOpen = useVeyluneStore((s) => s.debugOverlayOpen);
  const qualityPreset = useVeyluneStore((s) => s.qualityPreset);
  const photosensitivityMode = useVeyluneStore((s) => s.photosensitivityMode);
  const dreadBucket = useVeyluneStore((s) => Math.round(s.dread / 4) * 4);

  const postParams = useMemo(
    () => computeDreadPostParams(dreadBucket, photosensitivityMode, qualityPreset),
    [dreadBucket, photosensitivityMode, qualityPreset]
  );
  const aberrationOffset = useMemo(
    () => new THREE.Vector2(postParams.aberrationX, postParams.aberrationY),
    [postParams.aberrationX, postParams.aberrationY]
  );
  const colorGrade = useMemo(() => getThemeColorGrade(currentFloor), [currentFloor]);
  const mergeLetters = useVeyluneStore((s) => s.mergeLetters);
  const addLetter = useVeyluneStore((s) => s.addLetter);
  const mergeWorldStates = useVeyluneStore((s) => s.mergeWorldStates);
  const applyWorldState = useVeyluneStore((s) => s.applyWorldState);
  const mergeBooks = useVeyluneStore((s) => s.mergeBooks);
  const upsertLocalBook = useVeyluneStore((s) => s.upsertLocalBook);
  const syncCommunityFromShared = useVeyluneStore((s) => s.syncCommunityFromShared);

  useEffect(() => {
    syncCommunityFromShared();
    return subscribeCommunityCrossSession(syncCommunityFromShared);
  }, [syncCommunityFromShared]);

  // Scattered atmospheric lore letters in the 3x3 nearby rooms on current floor
  const nearbyLoreLetters = useMemo(() => {
    const arr: Letter[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        arr.push(...getLoreLettersForChunk(cx + dx, cz + dz, currentFloor));
      }
    }
    return arr;
  }, [cx, cz, currentFloor]);

  useEffect(() => {
    setRoomToneForArchetype(getChunkLayout(cx, cz, currentFloor).archetype);
  }, [cx, cz, currentFloor]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchLettersNearChunk(cx, cz, 1, currentFloor),
      fetchWorldStatesNearChunk(cx, cz, 1),
      fetchBooksNearChunk(cx, cz, 1),
    ]).then(([loadedLetters, loadedStates, loadedBooks]) => {
      if (!active) return;
      if (loadedLetters.length > 0) mergeLetters(loadedLetters);
      if (loadedStates.length > 0) mergeWorldStates(loadedStates);
      if (loadedBooks.length > 0) mergeBooks(loadedBooks);
    });
    return () => {
      active = false;
    };
  }, [cx, cz, currentFloor, mergeLetters, mergeWorldStates, mergeBooks]);

  useEffect(() => {
    const channel = supabase
      .channel('veylune-persistent-world')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'letters' },
        (payload) => addLetter(payload.new as Letter)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'world_states' },
        (payload) => {
          if (payload.new) applyWorldState(payload.new as WorldStateRecord);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'books' },
        (payload) => {
          if (payload.new) upsertLocalBook(payload.new as BookRecord);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [addLetter, applyWorldState, upsertLocalBook]);

  const allVisibleLetters = useMemo(
    () => [
      ...nearbyLoreLetters,
      ...secretLetters,
      ...letters.filter((l) => !isTimeCapsuleExpired(l.expires_at)),
    ],
    [nearbyLoreLetters, secretLetters, letters]
  );

  return (
    <Canvas
      shadows="soft"
      dpr={qualityPreset === 'low' ? 1 : [1, 1.35]}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 0.9,
      }}
      camera={{ fov: 66, near: 0.08, far: 48, position: [0, 1.68, 4.4] }}
      className="block h-full w-full"
    >
      <color attach="background" args={['#050408']} />
      <fogExp2 attach="fog" args={['#07050c', 0.068]} />

      <GlobalFlameClock />
      <InfiniteLibrary />
      <AtmosphereEffects />
      <FireV2 />
      <Jonakis />
      <HandCandle />
      <Hauntings />
      <HornedOnes />
      <InkThings />
      <HellEvent />

      {allVisibleLetters.map((letter) => (
        <FloatingLetter
          key={letter.id}
          letter={letter}
          isHovered={hovered?.type === 'letter' && hovered.id === letter.id}
        />
      ))}

      <PlayerController />
      <DreadDirectorSystem />
      {debugOverlayOpen && <DebugProbe />}

      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur luminanceThreshold={0.95} intensity={0.78} radius={0.68} />
        <ChromaticAberration
          offset={aberrationOffset}
          radialModulation={false}
          modulationOffset={0.15}
        />
        <HueSaturation hue={colorGrade.hue} saturation={colorGrade.saturation} />
        <BrightnessContrast brightness={colorGrade.brightness} contrast={colorGrade.contrast} />
        <Noise opacity={postParams.grainOpacity} blendFunction={BlendFunction.SOFT_LIGHT} />
        <Vignette eskil={false} offset={0.22} darkness={0.78} />
      </EffectComposer>
    </Canvas>
  );
}