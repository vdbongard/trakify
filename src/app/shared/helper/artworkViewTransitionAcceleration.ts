import { EPISODE_STILL_TRANSITION_NAME } from '@constants';

const ARTWORK_GROUP_PATTERN = /^::view-transition-group\((?:show-|person-).+\)$/;
const EPISODE_STILL_GROUP = `::view-transition-group(${EPISODE_STILL_TRANSITION_NAME})`;
const UA_GROUP_ANIMATION_PREFIX = '-ua-view-transition-group-anim-';
const ASPECT_RATIO_TOLERANCE = 0.03;

export function accelerateArtworkViewTransition(transition: ViewTransition): void {
  if (
    typeof document === 'undefined' ||
    typeof document.getAnimations !== 'function' ||
    typeof document.documentElement?.animate !== 'function' ||
    typeof DOMMatrixReadOnly === 'undefined'
  ) {
    return;
  }
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  let isFinished = false;
  let createdAnimations: Animation[] = [];
  void transition.ready
    .then(() => {
      if (isFinished) return;
      createdAnimations = promoteArtworkGroupAnimations();
    })
    .catch(() => undefined);
  void transition.finished
    .catch(() => undefined)
    .finally(() => {
      isFinished = true;
      for (const animation of createdAnimations) {
        animation.cancel();
      }
      createdAnimations = [];
    });
}

interface Position2D {
  x: number;
  y: number;
}

interface GroupTransformGeometry {
  from: Position2D;
  to: Position2D;
  scaleX: number;
  scaleY: number;
}

interface PromotableAnimation {
  pseudoElement: string;
  fromFrame: ComputedKeyframe;
  toFrame: ComputedKeyframe;
  duration: number;
  easing: string;
  delay: number;
  startTime: CSSNumberish | null;
}

function promoteArtworkGroupAnimations(): Animation[] {
  const promoted: Animation[] = [];
  for (const animation of document.getAnimations()) {
    const replacement = promoteSingleAnimation(animation);
    if (replacement) {
      promoted.push(replacement);
    }
  }
  return promoted;
}

function promoteSingleAnimation(animation: Animation): Animation | null {
  const promotable = extractPromotableAnimation(animation);
  if (!promotable) return null;

  const { pseudoElement, fromFrame, toFrame, duration, easing, delay, startTime } = promotable;
  const geometry = cancelAndMeasureGroupGeometry(
    animation,
    pseudoElement,
    fromFrame,
    toFrame,
    startTime,
  );
  if (!geometry) return null;

  try {
    const replacement = document.documentElement.animate(
      [
        {
          transform: `translate3d(${geometry.from.x}px, ${geometry.from.y}px, 0) scale(${geometry.scaleX}, ${geometry.scaleY})`,
        },
        {
          transform: `translate3d(${geometry.to.x}px, ${geometry.to.y}px, 0) scale(1, 1)`,
        },
      ],
      {
        pseudoElement,
        duration,
        easing,
        delay,
        fill: 'backwards',
      },
    );
    if (startTime !== null) {
      replacement.startTime = startTime;
    }
    return replacement;
  } catch {
    restoreAnimation(animation, startTime);
    return null;
  }
}

function extractPromotableAnimation(animation: Animation): PromotableAnimation | null {
  if (!isUaGroupAnimation(animation)) return null;

  const effect = animation.effect;
  if (!(effect instanceof KeyframeEffect)) return null;

  const pseudoElement = effect.pseudoElement;
  const keyframes = effect.getKeyframes();
  if (!pseudoElement || !isArtworkGroupPseudoElement(pseudoElement) || keyframes.length < 2) {
    return null;
  }

  const timing = effect.getTiming();
  const duration = typeof timing.duration === 'number' ? timing.duration : 0;
  if (duration <= 0) return null;

  const fromFrame = keyframes[0];
  return {
    pseudoElement,
    fromFrame,
    toFrame: keyframes[keyframes.length - 1],
    duration,
    easing: resolveAnimationEasing(fromFrame, timing),
    delay: typeof timing.delay === 'number' ? timing.delay : 0,
    startTime: animation.startTime ?? null,
  };
}

function isUaGroupAnimation(animation: Animation): boolean {
  const name = (animation as CSSAnimation).animationName;
  return typeof name === 'string' && name.startsWith(UA_GROUP_ANIMATION_PREFIX);
}

function resolveAnimationEasing(fromFrame: ComputedKeyframe, timing: ComputedEffectTiming): string {
  // CSS @keyframes animations expose `animation-timing-function` on the starting keyframe while
  // `effect.getTiming().easing` remains `'linear'`.
  if (typeof fromFrame.easing === 'string' && fromFrame.easing) return fromFrame.easing;
  if (typeof timing.easing === 'string' && timing.easing) return timing.easing;
  return 'ease';
}

function cancelAndMeasureGroupGeometry(
  animation: Animation,
  pseudoElement: string,
  fromFrame: ComputedKeyframe,
  toFrame: ComputedKeyframe,
  startTime: CSSNumberish | null,
): GroupTransformGeometry | null {
  const oldWidth = parseDimension(fromFrame['width']);
  const oldHeight = parseDimension(fromFrame['height']);
  const fromPosition = parseTranslation(fromFrame['transform']);
  if (!oldWidth || !oldHeight || !fromPosition) return null;

  // Cancel the UA width/height animation before reading computed styles so `width`, `height`,
  // `transform`, and `transformOrigin` reflect the static end state rather than t=0.
  animation.cancel();
  const endState = measureEndGroupState(pseudoElement, toFrame);
  if (
    !endState ||
    !hasCompatibleAspectRatio(oldWidth, oldHeight, endState.width, endState.height)
  ) {
    restoreAnimation(animation, startTime);
    return null;
  }

  const scaleX = oldWidth / endState.width;
  const scaleY = oldHeight / endState.height;
  const [originX, originY] = parseTransformOrigin(
    endState.transformOrigin,
    endState.width,
    endState.height,
  );

  return {
    from: {
      x: fromPosition.x - originX * (1 - scaleX),
      y: fromPosition.y - originY * (1 - scaleY),
    },
    to: endState.position,
    scaleX,
    scaleY,
  };
}

function measureEndGroupState(
  pseudoElement: string,
  toFrame: ComputedKeyframe,
): { width: number; height: number; position: Position2D; transformOrigin: string } | null {
  const computed = getComputedStyle(document.documentElement, pseudoElement);
  const width = parseDimension(toFrame['width']) ?? parseDimension(computed.width);
  const height = parseDimension(toFrame['height']) ?? parseDimension(computed.height);
  const position = parseTranslation(toFrame['transform']) ?? parseTranslation(computed.transform);
  if (!width || !height || !position) return null;
  return { width, height, position, transformOrigin: computed.transformOrigin };
}

function restoreAnimation(animation: Animation, startTime: CSSNumberish | null): void {
  animation.play();
  if (startTime !== null) {
    animation.startTime = startTime;
  }
}

function isArtworkGroupPseudoElement(pseudoElement: string): boolean {
  return pseudoElement === EPISODE_STILL_GROUP || ARTWORK_GROUP_PATTERN.test(pseudoElement);
}

function hasCompatibleAspectRatio(
  oldWidth: number,
  oldHeight: number,
  newWidth: number,
  newHeight: number,
): boolean {
  const oldRatio = oldWidth / oldHeight;
  const newRatio = newWidth / newHeight;
  return Math.max(oldRatio / newRatio, newRatio / oldRatio) <= 1 + ASPECT_RATIO_TOLERANCE;
}

function parseDimension(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseTranslation(value: unknown): Position2D | null {
  if (typeof value !== 'string' || !value) return null;
  if (value === 'none') return { x: 0, y: 0 };
  try {
    const matrix = new DOMMatrixReadOnly(value);
    if (
      !matrix.is2D ||
      Math.abs(matrix.a - 1) > 1e-4 ||
      Math.abs(matrix.d - 1) > 1e-4 ||
      Math.abs(matrix.b) > 1e-4 ||
      Math.abs(matrix.c) > 1e-4
    ) {
      return null;
    }
    return { x: matrix.m41, y: matrix.m42 };
  } catch {
    return null;
  }
}

function parseTransformOrigin(
  origin: string,
  width: number,
  height: number,
): readonly [number, number] {
  const parts = origin.trim().split(/\s+/);
  return [parseOriginAxis(parts[0], width), parseOriginAxis(parts[1], height)];
}

function parseOriginAxis(part: string | undefined, axisSize: number): number {
  if (!part) return axisSize / 2;
  const parsed = Number.parseFloat(part);
  if (!Number.isFinite(parsed)) return axisSize / 2;
  return part.endsWith('%') ? (parsed / 100) * axisSize : parsed;
}
