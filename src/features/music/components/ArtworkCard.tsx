import React, {useEffect, useState} from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {radii} from '@/core/theme/tokens';
import {useTheme} from '@/core/theme/ThemeContext';

interface ArtworkCardProps {
  artworkUri: string | null;
  size?: number;
  title?: string;
  glowColor?: string | null;
}

/**
 * Renders foreground album artwork strictly above a separate ambient glow layer.
 * Falls back cleanly if artworkUri is missing or fails to decode—never shows a black square.
 */
export const ArtworkCard: React.FC<ArtworkCardProps> = ({
  artworkUri,
  size = 140,
  title,
  glowColor,
}) => {
  const theme = useTheme();
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setLoadFailed(false);
  }, [artworkUri]);

  const showImage = Boolean(artworkUri && !loadFailed);

  return (
    <View style={[styles.wrapper, {width: size, height: size}]}>
      {glowColor && showImage ? (
        <View
          pointerEvents="none"
          style={[
            styles.glowBehind,
            {
              width: size + 16,
              height: size + 16,
              borderRadius: radii.lg,
              backgroundColor: glowColor,
            },
          ]}
        />
      ) : null}

      {showImage && artworkUri ? (
        <Image
          source={{uri: artworkUri}}
          onError={() => setLoadFailed(true)}
          style={[
            styles.image,
            {
              width: size,
              height: size,
              borderRadius: radii.md,
              borderColor: glowColor || theme.cardBorder,
            },
          ]}
          resizeMode="cover"
        />
      ) : (
        <View
          style={[
            styles.placeholder,
            {
              width: size,
              height: size,
              borderRadius: radii.md,
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.cardBorder,
            },
          ]}>
          <Text style={[styles.note, {color: theme.accent}]}>♪</Text>
          {title ? (
            <Text numberOfLines={1} style={[styles.fallbackTitle, {color: theme.textMuted}]}>
              {title}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowBehind: {
    position: 'absolute',
    opacity: 0.28,
    zIndex: 0,
  },
  image: {
    borderWidth: 1,
    zIndex: 2,
  },
  placeholder: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    zIndex: 2,
  },
  note: {
    fontSize: 38,
    fontWeight: '700',
  },
  fallbackTitle: {
    fontSize: 11,
    marginTop: 4,
  },
});
