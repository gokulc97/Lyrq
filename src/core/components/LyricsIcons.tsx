import React from 'react';
import Svg, {Circle, Path, Rect} from 'react-native-svg';

interface IconProps {
  size?: number;
  color?: string;
}

export const EyeIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M2 12C3.8 8.2 7.6 5.5 12 5.5C16.4 5.5 20.2 8.2 22 12C20.2 15.8 16.4 18.5 12 18.5C7.6 18.5 3.8 15.8 2 12Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={2} />
    </Svg>
  );
};

export const InfoIcon: React.FC<IconProps> = ({size = 19, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={2} />
      <Path d="M12 11V16" stroke={color} strokeWidth={2.1} strokeLinecap="round" />
      <Circle cx={12} cy={7.8} r={1.1} fill={color} />
    </Svg>
  );
};

export const BackArrowIcon: React.FC<IconProps> = ({size = 20, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 18L9 12L15 6"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const ArrowUpIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 19V5M6 11L12 5L18 11"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const ArrowDownIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 5V19M6 13L12 19L18 13"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const ArrowLeftIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M19 12H5M11 6L5 12L11 18"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const ArrowRightIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 12H19M13 6L19 12L13 18"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const SearchIcon: React.FC<IconProps> = ({size = 19, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={7} stroke={color} strokeWidth={2.1} />
      <Path d="M20 20L16.2 16.2" stroke={color} strokeWidth={2.1} strokeLinecap="round" />
    </Svg>
  );
};

export const HamburgerMenuIcon: React.FC<IconProps> = ({size = 20, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M4 7H20M4 12H20M4 17H20" stroke={color} strokeWidth={2.1} strokeLinecap="round" />
    </Svg>
  );
};

export const SettingsIcon: React.FC<IconProps> = ({size = 19, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={3.2} stroke={color} strokeWidth={2} />
      <Path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const ExpandIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 3H21V9M9 21H3V15M21 3L14 10M3 21L10 14"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const SwapIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M7 16V4M7 4L3 8M7 4L11 8M17 8V20M17 20L13 16M17 20L21 16"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const FontIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 20L9.5 4H12.5L18 20M6 15H16M20 12V20"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const PaletteIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 2.5C6.8 2.5 2.5 6.8 2.5 12C2.5 17.2 6.8 21.5 12 21.5C13.3 21.5 14.3 20.5 14.3 19.2C14.3 18.6 14.1 18.1 13.8 17.7C13.5 17.3 13.3 16.8 13.3 16.2C13.3 15 14.3 14 15.5 14H17.8C19.9 14 21.5 12.4 21.5 10.3C21.5 5.9 17.2 2.5 12 2.5Z"
        stroke={color}
        strokeWidth={1.9}
      />
      <Circle cx={7.5} cy={11} r={1.2} fill={color} />
      <Circle cx={10.5} cy={7.5} r={1.2} fill={color} />
      <Circle cx={15} cy={7.5} r={1.2} fill={color} />
    </Svg>
  );
};

export const LockIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={5} y={11} width={14} height={10} rx={2.5} stroke={color} strokeWidth={2} />
      <Path
        d="M8 11V7.5C8 5.3 9.8 3.5 12 3.5C14.2 3.5 16 5.3 16 7.5V11"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
};

export const WidgetIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={4} width={8} height={8} rx={2} stroke={color} strokeWidth={2} />
      <Rect x={13} y={4} width={8} height={6} rx={2} stroke={color} strokeWidth={2} />
      <Rect x={3} y={14} width={18} height={6} rx={2} stroke={color} strokeWidth={2} />
    </Svg>
  );
};

export const NotificationIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M18 8A6 6 0 0 0 6 8C6 15 3 17 3 17H21C21 17 18 15 18 8ZM13.7 21A2 2 0 0 1 10.3 21"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const OverlayIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={4} width={18} height={16} rx={3} stroke={color} strokeWidth={2} />
      <Rect x={7} y={11} width={10} height={5} rx={2} fill={color} />
    </Svg>
  );
};

export const HistoryIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 12A9 9 0 1 0 6 5.3L3 8M3 3V8H8M12 7V12L15.5 14"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const AppleMapsBrandIcon: React.FC<IconProps> = ({size = 12, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M16.52 12.71C16.5 10.17 18.61 8.93 18.7 8.87C17.5 7.13 15.65 6.89 15 6.84C13.43 6.68 11.91 7.77 11.11 7.77C10.3 7.77 9.07 6.86 7.76 6.89C6.06 6.92 4.48 7.89 3.62 9.4C1.83 12.5 3.17 17.07 4.88 19.56C5.73 20.78 6.72 22.14 8.02 22.09C9.3 22.04 9.79 21.27 11.33 21.27C12.87 21.27 13.32 22.09 14.66 22.06C16.03 22.04 16.89 20.84 17.71 19.61C18.69 18.2 19.08 16.82 19.1 16.75C19.07 16.74 16.54 15.77 16.52 12.71ZM13.97 5.21C14.66 4.37 15.13 3.21 15 2.04C14 2.08 12.78 2.71 12.06 3.55C11.43 4.28 10.87 5.47 11.02 6.61C12.14 6.7 13.28 6.04 13.97 5.21Z"
        fill={color}
      />
    </Svg>
  );
};

export const MapNavigationFooterIcon: React.FC<{
  size?: number;
  variant?: 'turn' | 'arrow';
  color?: string;
}> = ({size = 13, variant = 'turn', color = '#9CA3AF'}) => {
  if (variant === 'arrow') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d="M3 11.2L20.5 3.5L12.8 21L10.6 13.4L3 11.2Z" fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 2.2L21.8 12L12 21.8L2.2 12L12 2.2Z" fill={color} />
      <Path
        d="M9.5 15.5V11.2C9.5 10.3 10.2 9.6 11.1 9.6H14.8M14.8 9.6L12.7 7.5M14.8 9.6L12.7 11.7"
        stroke="#1B1C20"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const PlayTriangleIcon: React.FC<IconProps> = ({size = 13, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M7.5 5.2C7.5 4.4 8.4 3.9 9.1 4.3L19.4 11.1C20.0 11.5 20.0 12.5 19.4 12.9L9.1 19.7C8.4 20.1 7.5 19.6 7.5 18.8V5.2Z"
        fill={color}
      />
    </Svg>
  );
};

export const PauseBarsIcon: React.FC<IconProps> = ({size = 24, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={6} y={5} width={4.2} height={14} rx={1.6} fill={color} />
      <Rect x={13.8} y={5} width={4.2} height={14} rx={1.6} fill={color} />
    </Svg>
  );
};

export const PreviousTrackIcon: React.FC<IconProps> = ({size = 22, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M11.6 6.2C11.6 5.4 10.7 4.9 10.0 5.4L3.4 11.2C2.9 11.6 2.9 12.4 3.4 12.8L10.0 18.6C10.7 19.1 11.6 18.6 11.6 17.8V6.2Z"
        fill={color}
      />
      <Path
        d="M20.4 6.2C20.4 5.4 19.5 4.9 18.8 5.4L12.2 11.2C11.7 11.6 11.7 12.4 12.2 12.8L18.8 18.6C19.5 19.1 20.4 18.6 20.4 17.8V6.2Z"
        fill={color}
      />
    </Svg>
  );
};

export const NextTrackIcon: React.FC<IconProps> = ({size = 22, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3.6 6.2C3.6 5.4 4.5 4.9 5.2 5.4L11.8 11.2C12.3 11.6 12.3 12.4 11.8 12.8L5.2 18.6C4.5 19.1 3.6 18.6 3.6 17.8V6.2Z"
        fill={color}
      />
      <Path
        d="M12.4 6.2C12.4 5.4 13.3 4.9 14.0 5.4L20.6 11.2C21.1 11.6 21.1 12.4 20.6 12.8L14.0 18.6C13.3 19.1 12.4 18.6 12.4 17.8V6.2Z"
        fill={color}
      />
    </Svg>
  );
};

export const QuoteBubbleIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.5 6.5C4.5 5.1 5.6 4 7 4H17C18.4 4 19.5 5.1 19.5 6.5V14.5C19.5 15.9 18.4 17 17 17H10.5L6.5 20.5V17H7C5.6 17 4.5 15.9 4.5 14.5V6.5Z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <Path
        d="M9.5 9.5H10.5V11.2C10.5 12 9.9 12.5 9.2 12.5M13.5 9.5H14.5V11.2C14.5 12 13.9 12.5 13.2 12.5"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
};

export const PlaylistIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={5.5} cy={7} r={1.2} fill={color} />
      <Circle cx={5.5} cy={12} r={1.2} fill={color} />
      <Circle cx={5.5} cy={17} r={1.2} fill={color} />
      <Path
        d="M9.5 7H19.5M9.5 12H19.5M9.5 17H19.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
};

export const LyricsStyleIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={4} width={18} height={11} stroke={color} strokeWidth={2} />
      <Path d="M7 8H17M7 11.5H13" stroke={color} strokeWidth={2} strokeLinecap="square" />
      <Rect x={5} y={18} width={14} height={2.5} fill={color} />
    </Svg>
  );
};

export const ChevronRightIcon: React.FC<IconProps> = ({size = 14, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 6L15 12L9 18"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </Svg>
  );
};

export const ChevronUpIcon: React.FC<IconProps> = ({size = 20, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 15L12 9L18 15"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const ChevronDownIcon: React.FC<IconProps> = ({size = 20, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 9L12 15L18 9"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const MusicNoteIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 18V5L20 3V16"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={6.5} cy={18} r={2.5} stroke={color} strokeWidth={1.9} />
      <Circle cx={17.5} cy={16} r={2.5} stroke={color} strokeWidth={1.9} />
    </Svg>
  );
};

export const WaveformIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 10V14M8 7V17M12 4V20M16 7V17M20 10V14"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="square"
      />
    </Svg>
  );
};

export const DiagnosticsIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 14L6.5 6H17.5L20 14V19H4V14Z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <Path d="M4 14H20" stroke={color} strokeWidth={1.9} />
    </Svg>
  );
};

export const SyncIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 7H14M18 7H20M4 12H8M12 12H20M4 17H15M19 17H20"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="square"
      />
      <Rect x={14} y={5} width={4} height={4} stroke={color} strokeWidth={1.8} />
      <Rect x={8} y={10} width={4} height={4} stroke={color} strokeWidth={1.8} />
      <Rect x={15} y={15} width={4} height={4} stroke={color} strokeWidth={1.8} />
    </Svg>
  );
};

export const SourcesIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={4} y={4} width={7} height={7} stroke={color} strokeWidth={1.9} />
      <Rect x={13} y={4} width={7} height={7} stroke={color} strokeWidth={1.9} />
      <Rect x={4} y={13} width={7} height={7} stroke={color} strokeWidth={1.9} />
      <Rect x={13} y={13} width={7} height={7} stroke={color} strokeWidth={1.9} />
    </Svg>
  );
};

export const BluetoothIcon: React.FC<IconProps> = ({size = 14, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.5 7.5L17.5 16.5L12 21V3L17.5 7.5L6.5 16.5"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const HeadphonesIcon: React.FC<IconProps> = ({size = 14, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.5 15V12A7.5 7.5 0 0 1 19.5 12V15"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Rect x={3} y={13.5} width={4} height={6.5} stroke={color} strokeWidth={2} />
      <Rect x={17} y={13.5} width={4} height={6.5} stroke={color} strokeWidth={2} />
    </Svg>
  );
};

export const UsbIcon: React.FC<IconProps> = ({size = 14, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={7.5} y={7} width={9} height={9} stroke={color} strokeWidth={2} />
      <Path
        d="M10 3.5V7M14 3.5V7M12 16V21"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
};

export const SpeakerIcon: React.FC<IconProps> = ({size = 14, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.5 9.5H8.5L13.5 5.5V18.5L8.5 14.5H4.5V9.5Z"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Path
        d="M17 9C18.8 10.7 18.8 13.3 17 15"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
};

export const AudioOutputCategoryIcon: React.FC<{
  category?: string;
  connectionType?: string;
  size?: number;
  color?: string;
}> = ({category, connectionType, size = 14, color = '#FFFFFF'}) => {
  const conn = (connectionType || '').toLowerCase();
  if (
    category === 'bluetooth_headphones' ||
    category === 'bluetooth_speaker' ||
    conn.includes('bluetooth')
  ) {
    return <BluetoothIcon size={size} color={color} />;
  }
  if (category === 'wired_headphones' || conn.includes('wired')) {
    return <HeadphonesIcon size={size} color={color} />;
  }
  if (category === 'usb_dac' || conn.includes('usb')) {
    return <UsbIcon size={size} color={color} />;
  }
  return <SpeakerIcon size={size} color={color} />;
};

export const SpotifyLogoIcon: React.FC<IconProps> = ({size = 14}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={10} fill="#1DB954" />
      <Path
        d="M7.2 9.4C10.5 8.4 14.4 8.6 17.3 10.2"
        stroke="#08100A"
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M8.1 12.7C10.9 11.9 14.0 12.1 16.4 13.5"
        stroke="#08100A"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <Path
        d="M9.0 15.8C11.2 15.2 13.6 15.4 15.5 16.5"
        stroke="#08100A"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </Svg>
  );
};

export const AppleMusicLogoIcon: React.FC<IconProps> = ({size = 14}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={2} y={2} width={20} height={20} rx={0} fill="#FA243C" />
      <Path
        d="M15.8 6.8L9.8 8.3V15.4M15.8 6.8V14.1M15.8 9.2L9.8 10.7"
        stroke="#FFFFFF"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={8.3} cy={15.6} r={1.8} fill="#FFFFFF" />
      <Circle cx={14.3} cy={14.3} r={1.8} fill="#FFFFFF" />
    </Svg>
  );
};

export const YouTubeMusicLogoIcon: React.FC<IconProps> = ({size = 14}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={10} fill="#FF0000" />
      <Circle cx={12} cy={12} r={6.2} stroke="#FFFFFF" strokeWidth={1.4} />
      <Path d="M10.4 9.2L15.4 12L10.4 14.8V9.2Z" fill="#FFFFFF" />
    </Svg>
  );
};

export const SourceAppBadgeIcon: React.FC<{
  packageName?: string;
  appName?: string;
  size?: number;
  color?: string;
}> = ({packageName = '', appName = '', size = 14, color = '#FFFFFF'}) => {
  const normalized = `${packageName} ${appName}`.toLowerCase();
  if (normalized.includes('spotify')) {
    return <SpotifyLogoIcon size={size} />;
  }
  if (normalized.includes('apple')) {
    return <AppleMusicLogoIcon size={size} />;
  }
  if (normalized.includes('youtube')) {
    return <YouTubeMusicLogoIcon size={size} />;
  }
  return <MusicNoteIcon size={size} color={color} />;
};

export const ResetIcon: React.FC<IconProps> = ({size = 18, color = '#FFFFFF'}) => {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 12C3 7.03 7.03 3 12 3C15.1 3 17.83 4.57 19.44 6.96M21 12C21 16.97 16.97 21 12 21C8.9 21 6.17 19.43 4.56 17.04"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M19.5 3.5V7.5H15.5M4.5 20.5V16.5H8.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};
