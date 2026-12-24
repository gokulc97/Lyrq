import React, {useEffect} from 'react';
import {StyleSheet, View} from 'react-native';
import Animated, {
  cancelAnimation, Easing, SharedValue, useAnimatedStyle, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';

const Dot = ({phase, index, color}: {phase: SharedValue<number>; index: number; color: string}) => {
  const motion = useAnimatedStyle(() => {
    const rise = Math.max(0, Math.sin(phase.value * 2 * Math.PI - index * 0.94));
    return {
      opacity: 0.65 + 0.35 * rise,
      transform: [{translateY: -7 * rise}, {scale: 1 + 0.13 * rise}],
    };
  });
  return <Animated.View style={[styles.dot, {backgroundColor: color}, motion]} />;
};

export const WavingDots = React.memo(({playing, color}: {playing: boolean; color: string}) => {
  const phase = useSharedValue(0);
  useEffect(() => {
    if (!playing) return;
    phase.value = 0;
    phase.value = withRepeat(withTiming(1, {duration: 1040, easing: Easing.linear}), -1, false);
    return () => cancelAnimation(phase);
  }, [playing, phase]);

  return (
    <View accessible accessibilityLabel="Instrumental" testID="lyric-wave" style={styles.wave}>
      {[0, 1, 2].map(index => <Dot key={index} index={index} phase={phase} color={color} />)}
    </View>
  );
});

const styles = StyleSheet.create({
  wave: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    height: 64, gap: 7, paddingTop: 6,
  },
  dot: {height: 12, width: 12, borderRadius: 6},
});
