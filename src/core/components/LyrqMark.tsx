import React from 'react';
import Svg, {Circle, Path, Rect} from 'react-native-svg';

export const LyrqMark = ({size, color}: {size: number; color: string}) => (
  <Svg width={size} height={size} viewBox="0 0 32 32">
    <Path fill={color} d="M3 5H10V23H29V30H3ZM13 11H19V20H13ZM22 2H28V20H22Z" />
  </Svg>
);

// A cropped record sleeve when an external player supplies no artwork.
export const SignalSleeve = ({size, paper, ink}: {size: number; paper: string; ink: string}) => (
  <Svg width={size} height={size} viewBox="0 0 160 160">
    <Rect width="160" height="160" fill={paper} />
    <Circle cx="144" cy="114" r="92" fill={ink} />
    {[81, 76, 71, 66, 61, 56, 51].map((r) => (
      <Circle
        key={r}
        cx="144"
        cy="114"
        r={r}
        fill="none"
        strokeWidth="0.8"
        stroke={paper}
        opacity={0.6}
      />
    ))}
    <Circle cx="144" cy="114" r="36" fill={paper} />
    <Circle cx="144" cy="114" r="6" fill={ink} />
    <Path
      fill={ink}
      transform="translate(10 10) scale(1.4)"
      d="M3 5H10V23H29V30H3ZM13 11H19V20H13ZM22 2H28V20H22Z"
    />
  </Svg>
);
