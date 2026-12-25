import { type ReactNode, useId } from 'react';

import { cn } from '~/lib/utils';

/** Something there is. */
const SOLID = 'stroke-ink stroke-3';
/** Where something should be, and is not. */
const ABSENT = 'fill-none stroke-muted-foreground/45 stroke-3 [stroke-dasharray:9_9]';
/** A connection that works. */
const SIGNAL = 'fill-none stroke-signal';
/** Where a connection breaks off. */
const SPARKS = 'fill-none stroke-spark stroke-5 motion-safe:animate-pulse';

interface PictureProps {
  /** What the picture shows, for a screen reader. */
  readonly title: string;
  readonly children: ReactNode;
}

/** A picture in the theme's own colours, as wide as there is room for. */
function Picture({ title, children }: PictureProps) {
  const titleId = useId();
  return (
    <svg
      viewBox="0 0 320 200"
      role="img"
      aria-labelledby={titleId}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-auto w-full max-w-80"
    >
      <title id={titleId}>{title}</title>
      <ellipse cx="160" cy="184" rx="126" ry="7" className="fill-muted" />
      {children}
    </svg>
  );
}

const DOT_COLOR = { signal: 'fill-signal', spark: 'fill-spark', brain: 'fill-brain' } as const;

type Dot = readonly [x: number, y: number, radius: number, color: keyof typeof DOT_COLOR];

function Dots({ dots }: { readonly dots: readonly Dot[] }) {
  return dots.map(([x, y, radius, color]) => (
    <circle key={`${String(x)},${String(y)}`} cx={x} cy={y} r={radius} className={cn('stroke-background stroke-3', DOT_COLOR[color])} />
  ));
}

/** The right half of a brain, seen from the front; the left one mirrors it. The app's icon, `public/icon.svg`, has the same. */
const BRAIN_HALF = 'M0-40C6-51 25-51 29-38C43-38 51-26 46-15C57-8 57 10 47 16C49 30 37 40 25 37C19 47 4 47 0 38';
const BRAIN_EDGE_FOLDS = 'M29-38C31-30 27-25 20-26M46-15C39-19 32-15 32-8M47 16C41 15 37 19 37 25';

interface BrainProps {
  readonly transform: string;
  /** The folds in the middle of each half. */
  readonly folds: string;
  /** How far down the line between the halves goes. */
  readonly splitTo: number;
}

function Brain({ transform, folds, splitTo }: BrainProps) {
  return (
    <g transform={transform}>
      {[1, -1].map((side) => (
        <g key={side} transform={`scale(${String(side)} 1)`}>
          <path d={BRAIN_HALF} className={cn('fill-brain', SOLID)} />
          <path d={BRAIN_EDGE_FOLDS + folds} className="fill-none stroke-ink stroke-2 opacity-70" />
        </g>
      ))}
      <path d={`M0-38V${String(splitTo)}`} className={cn('fill-none', SOLID)} />
    </g>
  );
}

/** For the welcome: a brain at ease, with every connection in place. */
export function WelcomePicture() {
  return (
    <Picture title="A smiling brain, connected on both sides">
      <path
        d="M108 72L62 48L24 66M100 104L58 112L22 138M62 48L58 112M212 72L258 48L296 66M220 104L262 112L298 138M258 48L262 112"
        className={cn(SIGNAL, 'stroke-5')}
      />
      <Brain transform="translate(160 98) scale(1.42)" folds="M10-27C14-24 14-20 11-17" splitTo={-14} />
      <path d="M134 94V100M186 94V100M144 120C150 132 170 132 176 120" className="fill-none stroke-ink stroke-6" />
      <Dots
        dots={[
          [62, 48, 9, 'signal'],
          [24, 66, 7, 'spark'],
          [58, 112, 8, 'brain'],
          [22, 138, 7, 'signal'],
          [258, 48, 9, 'spark'],
          [296, 66, 7, 'signal'],
          [262, 112, 8, 'signal'],
          [298, 138, 7, 'brain']
        ]}
      />
    </Picture>
  );
}

/** For a page there is not: a 404, wired to the brain that is its zero. */
export function PageNotFoundPicture() {
  return (
    <Picture title="The number 404, drawn as connections to a brain, which is its zero">
      <path d="M72 46L32 118H112M84 88V156M262 46L222 118H296M274 88V156M208 118H222" className={cn(SIGNAL, 'stroke-6')} />
      <Brain transform="translate(160 104)" folds="M11-12C20-15 25-7 20 0C17 6 22 11 29 8M1 15C8 12 13 17 11 24" splitTo={36} />
      <Dots
        dots={[
          [72, 46, 7, 'signal'],
          [32, 118, 7, 'spark'],
          [84, 88, 7, 'spark'],
          [84, 156, 7, 'signal'],
          [262, 46, 7, 'spark'],
          [222, 118, 7, 'signal'],
          [296, 118, 7, 'signal'],
          [274, 88, 7, 'signal'],
          [274, 156, 7, 'spark']
        ]}
      />
    </Picture>
  );
}

/** For a thread there is not: a neuron draws a speech bubble, and its signal breaks off halfway. */
export function ThreadNotFoundPicture() {
  return (
    <Picture title="A neuron whose signal draws a speech bubble and breaks off halfway">
      <path d="M214 36H262C278 36 290 48 290 64V100C290 116 278 128 262 128H218L192 152V128H184" className={ABSENT} />
      <path
        d="M54 88C44 76 46 62 32 52M43 72C34 72 28 76 18 74M48 102C34 104 30 114 14 112M54 118C48 132 34 134 30 150M44 132C50 140 48 150 54 160M72 84C74 70 66 62 72 46"
        className={cn(SIGNAL, 'stroke-4')}
      />
      <path d="M84 108C106 112 98 156 118 156C140 156 124 124 124 100V64C124 48 136 36 152 36H180" className={cn(SIGNAL, 'stroke-6')} />
      <path
        d="M50 84C58 76 76 78 84 90C92 100 90 116 78 121C66 127 50 122 46 110C43 100 44 90 50 84Z"
        className={cn('fill-brain', SOLID)}
      />
      <circle cx="66" cy="101" r="8" className={cn('fill-spark', SOLID)} />
      <Dots
        dots={[
          [32, 52, 7, 'signal'],
          [18, 74, 5, 'spark'],
          [14, 112, 7, 'signal'],
          [30, 150, 5, 'spark'],
          [54, 160, 7, 'signal'],
          [72, 46, 5, 'spark'],
          [180, 36, 8, 'signal']
        ]}
      />
      <path d="M194 24L200 13M197 36H208M194 48L200 59" className={SPARKS} />
      <path d="M184 82h0M208 82h0M232 82h0" className="stroke-muted-foreground/45 stroke-12" />
    </Picture>
  );
}

/** A network that goes on without what was in the middle of it, which the children draw. */
function NetworkWithout({ title, children }: PictureProps) {
  return (
    <Picture title={title}>
      <path
        d="M72 70L38 48L24 104L48 154L78 140M24 104L66 106M248 70L282 48L296 104L272 154L242 140M296 104L254 106"
        className={cn(SIGNAL, 'stroke-4')}
      />
      <path d="M80 73L104 82M76 106H100M86 138L104 132M240 73L216 82M244 106H220M234 138L216 132" className={ABSENT} />
      {children}
      <Dots
        dots={[
          [38, 48, 9, 'signal'],
          [24, 104, 7, 'spark'],
          [48, 154, 9, 'brain'],
          [282, 48, 9, 'brain'],
          [296, 104, 7, 'signal'],
          [272, 154, 9, 'spark'],
          [72, 70, 5, 'signal'],
          [66, 106, 5, 'signal'],
          [78, 140, 5, 'signal'],
          [248, 70, 5, 'signal'],
          [254, 106, 5, 'signal'],
          [242, 140, 5, 'signal']
        ]}
      />
    </Picture>
  );
}

/** For a project there is not: the folder is gone. */
export function ProjectNotFoundPicture() {
  return (
    <NetworkWithout title="A network around the empty outline of a folder">
      <path d="M104 56H142L156 74H216V152H104Z" className={cn(ABSENT, 'fill-muted')} />
      <path d="M104 92H216" className={ABSENT} />
    </NetworkWithout>
  );
}

/** For an agent there is not: the robot is gone. */
export function AgentNotFoundPicture() {
  return (
    <NetworkWithout title="A network around the empty outline of a robot">
      <rect x="110" y="56" width="100" height="98" rx="26" className={cn(ABSENT, 'fill-muted')} />
      <path d="M160 54V36M143 130H177" className={ABSENT} />
      <circle cx="160" cy="26" r="9" className={ABSENT} />
      <circle cx="139" cy="98" r="10" className={cn(ABSENT, '[stroke-dasharray:7_6]')} />
      <circle cx="181" cy="98" r="10" className={cn(ABSENT, '[stroke-dasharray:7_6]')} />
    </NetworkWithout>
  );
}

/** For a skill there is not: the page it was written on is gone. */
export function SkillNotFoundPicture() {
  return (
    <NetworkWithout title="A network around the empty outline of a written page">
      <path d="M118 46H186L206 66V160H118Z" className={cn(ABSENT, 'fill-muted')} />
      <path d="M186 46V66H206M136 92H188M136 114H188M136 136H168" className={ABSENT} />
    </NetworkWithout>
  );
}

/** For an MCP server there is not: nothing is plugged in where it was. */
export function McpServerNotFoundPicture() {
  return (
    <NetworkWithout title="A network around the empty outline of a plug">
      <path d="M116 78H204V104C204 130 186 144 160 144C134 144 116 130 116 104Z" className={cn(ABSENT, 'fill-muted')} />
      <path d="M140 78V44M180 78V44M160 144V172" className={ABSENT} />
    </NetworkWithout>
  );
}

/** For an error: a dizzy brain with a connection torn. */
export function ErrorPicture() {
  return (
    <Picture title="A dizzy brain with a torn connection and lightning around it">
      <path
        d="M108 132C80 168 56 118 22 146M212 132C226 156 240 158 250 148M280 122C290 110 298 124 310 112"
        className={cn(SIGNAL, 'stroke-6')}
      />
      <Brain transform="translate(160 98) scale(1.42)" folds="M10-27C14-24 14-20 11-17" splitTo={-14} />
      <path
        d="M127 90L142 104M142 90L127 104M178 90L193 104M193 90L178 104M141 126q6-8 12.500 0t12.500 0t12.500 0"
        className="fill-none stroke-ink stroke-5"
      />
      <Dots
        dots={[
          [22, 146, 7, 'signal'],
          [250, 148, 7, 'signal'],
          [280, 122, 7, 'signal']
        ]}
      />
      <path d="M256 130L251 118M266 140L270 152M264 128L270 115" className={SPARKS} />
      <path d="M74 22L52 54H66L58 82L84 46H69ZM256 30L242 52H252L247 72L265 47H254Z" className={cn('fill-spark', SOLID)} />
    </Picture>
  );
}
