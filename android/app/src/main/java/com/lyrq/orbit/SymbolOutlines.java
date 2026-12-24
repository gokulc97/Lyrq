package com.lyrq.orbit;

import android.graphics.Path;

/** Rounded, two-unit strokes in the same 24-unit grid as SymbolArt.
 * Build each reusable path once, outside the per-frame mesh calculations. */
final class SymbolOutlines {
    private final Path path = new Path();

    private SymbolOutlines line(float... xy) {
        path.moveTo(xy[0], xy[1]);
        for (int i = 2; i < xy.length; i += 2) path.lineTo(xy[i], xy[i + 1]);
        return this;
    }

    private SymbolOutlines c(float x1, float y1, float x2, float y2, float x, float y) {
        path.cubicTo(x1, y1, x2, y2, x, y);
        return this;
    }

    private SymbolOutlines q(float x1, float y1, float x, float y) {
        path.quadTo(x1, y1, x, y);
        return this;
    }

    private SymbolOutlines circle(float x, float y, float r) {
        path.addCircle(x, y, r, Path.Direction.CW);
        return this;
    }

    private SymbolOutlines eye(float x, float y) {
        return circle(x, y, 0.45f);
    }

    private SymbolOutlines oval(float l, float t, float r, float b) {
        path.addOval(l, t, r, b, Path.Direction.CW);
        return this;
    }

    private SymbolOutlines box(float l, float t, float r, float b, float radius) {
        path.addRoundRect(l, t, r, b, radius, radius, Path.Direction.CW);
        return this;
    }

    static Path make(LyricSymbol symbol) {
        SymbolOutlines art = new SymbolOutlines();
        switch (symbol) {
            case FEAR:
                art.circle(12,12,10).line(7,10,9,8).line(15,8,17,10).oval(9,13,15,19);
                break;
            case GHOST:
                art.line(4,21,4,10).c(4,0,20,0,20,10).line(20,10,20,21,16,18,12,21,8,18,4,21).eye(9,10)
                    .eye(15,10);
                break;
            case SNOW:
                art.line(12,2,12,22).line(3,7,21,17).line(3,17,21,7).line(9,4,12,7,15,4)
                    .line(9,20,12,17,15,20);
                break;
            case SPIDER:
                art.oval(8,7,16,20).line(8,11,4,8,4,4).line(16,11,20,8,20,4).line(2,12,8,13)
                    .line(22,12,16,13).line(2,19,4,16,8,16).line(22,19,20,16,16,16).circle(12,5,2);
                break;
            case SHADOW:
                art.circle(12,12,10).line(12,2,12,22).line(12,6,19,6).line(12,10,21,10).line(12,14,21,14)
                    .line(12,18,19,18);
                break;
            case PALETTE:
                art.line(12,2).c(-1,2,-2,21,11,22).c(18,22,10,14,17,14).c(25,14,23,2,12,2).circle(7,10,1)
                    .circle(12,7,1).circle(17,9,1).circle(7,15,1);
                break;
            case PAUSE:
                art.circle(12,12,10).line(9,8,9,16).line(15,8,15,16);
                break;
            case PLAY:
                art.circle(12,12,10).line(10,7,17,12,10,17,10,7);
                break;
            case REPEAT:
                art.line(3,10,3,6,20,6,16,2).line(20,6,16,10).line(21,14,21,18,4,18,8,22).line(4,18,8,14);
                break;
            case CLICK:
                art.line(8,8,21,13,16,15,21,20,19,22,14,17,12,21,8,8).line(3,3,5,5).line(9,2,9,4)
                    .line(2,9,4,9);
                break;
            case TRIP:
                art.box(3,6,21,20,3).line(9,6,9,3,15,3,15,6).line(8,6,8,20).line(16,6,16,20).line(7,20,7,22)
                    .line(17,20,17,22);
                break;
            case DEVIL:
                art.circle(12,13,9).line(4,9,2,2,8,5).line(16,5,22,2,20,9).line(7,10,10,12)
                    .line(17,10,14,12).line(9,16).q(12,19,15,16);
                break;
            case PULSE:
                art.line(2,12,6,12,9,3,14,21,17,12,22,12);
                break;
            case PAST:
                art.line(3,4,3,10,9,10).line(3,10).c(6,-2,23,1,22,13).c(21,24,6,25,3,16)
                    .line(12,7,12,13,16,15);
                break;
            case PRESENT:
                art.box(3,5,21,21,2).line(3,10,21,10).line(8,2,8,7).line(16,2,16,7).circle(12,15,2);
                break;
            case FUTURE:
                art.line(3,6,12,12,3,18,3,6).line(12,6,21,12,12,18,12,6);
                break;
            case LOCK:
                art.box(4,10,20,22,2).line(7,10,7,7).c(7,0,17,0,17,7).line(17,7,17,10).line(12,15,12,17);
                break;
            case PROMISE:
                art.line(12,2,21,6,20,15,12,22,4,15,3,6,12,2).line(8,12,11,15,16,9);
                break;
            case OK:
                art.circle(12,12,10).line(7,12,11,16,18,8);
                break;
            case WOOFER:
                art.box(5,2,19,22,2).circle(12,7,2).circle(12,15,4).eye(12,15);
                break;
            case SAD:
                art.circle(12,12,10).eye(8,10).eye(16,10).line(8,17).q(12,12,16,17).line(17,12,18,14);
                break;
            case ANGER:
                art.circle(12,12,10).line(6,8,10,10).line(18,8,14,10).eye(9,11).eye(15,11)
                    .line(9,17,12,15,15,17);
                break;
            case KISS:
                art.line(2,12).c(6,10,8,4,12,8).c(16,4,18,10,22,12).q(12,26,2,12).q(12,14,22,12);
                break;
            case HEARTBREAK:
                art.line(12,5).c(4,-3,-2,9,5,15).line(5,15,12,22,19,15).c(26,9,20,-3,12,5)
                    .line(12,5,9,11,14,13,11,18);
                break;
            case DANCE:
                art.circle(14,4,2).line(3,6,7,10,13,8,18,9,22,3).line(13,8,11,14,5,15,3,21)
                    .line(11,14,16,18,21,19);
                break;
            case HEADPHONES:
                art.line(3,14,3,11).c(3,-1,21,-1,21,11).line(21,11,21,14).box(3,12,8,21,2)
                    .box(16,12,21,21,2);
                break;
            case GUITAR:
                art.line(12,9).c(8,6,6,9,6,12).c(-4,15,9,28,12,18).c(15,18,18,16,15,12)
                    .line(15,12,22,5,19,2,12,9).circle(10,14,2).line(12,12,16,8);
                break;
            case PIANO:
                art.box(2,4,22,20,2).line(7,5,7,19).line(12,5,12,19).line(17,5,17,19).box(6,5,8,12,1)
                    .box(16,5,18,12,1);
                break;
            case DRUM:
                art.oval(3,7,21,13).line(3,10,3,18).q(12,24,21,18).line(21,18,21,10)
                    .line(3,12,8,20,12,13,16,20,21,12).line(6,2,11,9).line(19,2,15,9);
                break;
            case PERSON:
                art.circle(12,7,5).line(3,22,3,20).c(3,11,21,11,21,20).line(21,20,21,22,3,22);
                break;
            case WOMAN:
                art.line(3,18,5,9).c(6,0,18,0,19,9).line(19,9,21,18,16,18).line(8,18,3,18)
                    .line(7,10,12,6,17,10).c(17,19,7,19,7,10).line(6,22).q(12,16,18,22);
                break;
            case BABY:
                art.circle(12,13,9).eye(9,12).eye(15,12).line(9,16).q(12,19,15,16).line(12,8)
                    .c(6,8,12,-2,16,4);
                break;
            case FAMILY:
                art.circle(6,7,3).circle(18,7,3).circle(12,13,2).line(8,21,8,19).q(12,14,16,19)
                    .line(16,19,16,21).line(4,20,2,20,2,14).q(3,11,7,12).line(20,20,22,20,22,14)
                    .q(21,11,17,12);
                break;
            case FRIENDS:
                art.circle(9,7,4).line(2,21).q(9,6,16,21).line(2,21,16,21).line(16,3).c(22,3,22,11,16,11)
                    .line(17,14).q(22,15,22,20);
                break;
            case THOUGHT:
                art.oval(13,19,17,22).eye(20,22).box(2,2,22,16,7).line(9,7).c(10,3,18,7,12,10).eye(12,13);
                break;
            case TALK:
                art.line(4,3,20,3,22,5,22,15,20,17,10,17,4,22,4,17,2,15,2,5,4,3).line(7,8,17,8)
                    .line(7,12,13,12);
                break;
            case SLEEP:
                art.line(2,8,2,21).line(2,17,22,17,22,21).box(3,12,10,17,2).line(10,17,10,11,18,11)
                    .q(22,11,22,17).line(14,3,20,3,14,8,20,8);
                break;
            case BELL:
                art.line(3,18,6,14,6,9).c(6,1,18,1,18,9).line(18,9,18,14,21,18,3,18).line(10,21)
                    .q(12,23,14,21).line(12,2,12,3);
                break;
            case RING:
                art.circle(12,15,7).line(12,8,6,4,8,2,16,2,18,4,12,8);
                break;
            case GIFT:
                art.box(2,8,22,12,1).line(4,12,4,21,20,21,20,12).line(12,8,12,21).line(12,8)
                    .c(0,8,6,-5,12,8).c(24,8,18,-5,12,8);
                break;
            case MONEY:
                art.box(2,5,22,19,2).circle(12,12,4).eye(5,12).eye(19,12);
                break;
            case BAG:
                art.line(5,8,19,8,21,22,3,22,5,8).line(9,11,9,6).c(9,1,15,1,15,6).line(15,6,15,11);
                break;
            case SHOES:
                art.line(3,6,8,9,12,6,15,12,22,15,22,19,2,19,3,6).line(2,16,22,16).line(12,10,10,12);
                break;
            case GLASSES:
                art.line(2,8,10,8,10,13).c(10,19,2,19,2,12).line(2,12,2,8).line(14,8,22,8,22,12)
                    .c(22,19,14,19,14,13).line(14,13,14,8).line(10,10,14,10);
                break;
            case HAT:
                art.oval(2,16,22,20).line(5,16,8,5,12,7,16,5,19,16).line(6,12,18,12);
                break;
            case FLAG:
                art.line(4,22,4,3).q(8,1,12,4).q(16,7,21,3).line(21,3,21,13).q(16,17,12,14).q(8,11,4,13);
                break;
            case TARGET:
                art.circle(12,12,10).circle(12,12,6).circle(12,12,2).line(12,12,22,2);
                break;
            case DICE:
                art.box(3,3,21,21,4).eye(8,8).eye(16,8).eye(12,12).eye(8,16).eye(16,16);
                break;
            case TROPHY:
                art.line(6,3,18,3,18,10).c(18,18,6,18,6,10).line(6,10,6,3).line(6,5,2,5).q(2,12,6,12)
                    .line(18,5,22,5).q(22,12,18,12).line(12,16,12,21).line(7,21,17,21);
                break;
            case SWORD:
                art.line(7,14,18,3,22,2,21,7,10,17).line(4,11,13,20).line(3,21,8,16).line(2,19,5,22);
                break;
            case SHIELD:
                art.line(12,2,21,6).q(21,18,12,22).q(3,18,3,6).line(3,6,12,2,12,22).line(4,10,20,10);
                break;
            case PEACE:
                art.circle(12,12,10).line(12,2,12,22).line(5,19,12,12,19,19);
                break;
            case CHAIN:
                art.line(11,7,14,4).c(19,-1,25,6,20,11).line(20,11,17,14).line(7,10,4,13)
                    .c(-1,18,6,25,11,20).line(11,20,14,17).line(8,16,16,8);
                break;
            case CROSS:
                art.circle(12,12,10).line(8,8,16,16).line(16,8,8,16);
                break;
            case INFINITY:
                art.line(12,12).c(1,-6,-3,30,12,12).c(27,-6,23,30,12,12);
                break;
            case HOURGLASS:
                art.line(5,2,19,2,19,6,13,12,19,18,19,22,5,22,5,18,11,12,5,6,5,2).line(8,6,16,6)
                    .line(9,18,15,18);
                break;
            case LIGHTBULB:
                art.line(9,17,9,15).c(-2,2,26,-5,15,15).line(15,15,15,17,9,17).line(10,21,14,21)
                    .line(12,17,12,11).line(10,9,12,11,14,9);
                break;
            case BOOK:
                art.line(2,4).q(7,3,12,6).q(17,3,22,4).line(22,4,22,19).q(17,18,12,21).q(7,18,2,19)
                    .line(2,19,2,4).line(12,6,12,21);
                break;
            case PEN:
                art.line(3,21,5,15,18,2,22,6,9,19,3,21).line(15,5,19,9).line(5,15,9,19).line(14,21,22,21);
                break;
            case MAIL:
                art.box(2,5,22,19,2).line(3,6,12,13,21,6).line(3,18,9,11).line(21,18,15,11);
                break;
            case WORLD:
                art.circle(12,12,10).oval(8,2,16,22).line(2,12,22,12).line(4,6,20,6).line(4,18,20,18);
                break;
            case PLANET:
                art.circle(12,12,8).line(4,12).c(-4,21,8,18,13,15).c(22,11,27,5,20,8);
                break;
            case ROCKET:
                art.line(5,14).q(9,2,22,2).q(22,15,10,19).line(10,19,5,14,2,13,4,9,8,9)
                    .line(15,16,15,20,11,22,10,19).circle(15,9,2).line(6,18,2,22);
                break;
            case RAINBOW:
                art.line(2,18,2,15).c(2,1,22,1,22,15).line(22,15,22,18,18,18,18,15).c(18,7,6,7,6,15)
                    .line(6,15,6,18,2,18);
                break;
            case RAIN:
                art.line(6,14).c(0,14,0,6,6,6).c(8,0,17,1,18,7).c(24,7,24,14,18,14).line(8,13,6,18)
                    .line(13,13,10,21).line(17,16,15,21);
                break;
            case UMBRELLA:
                art.line(2,12).c(3,0,21,0,22,12).q(17,9,12,12).q(7,9,2,12).line(12,2,12,4).line(12,12,12,19)
                    .c(12,23,7,23,7,19);
                break;
            case TREE:
                art.line(12,2,5,10,8,10,3,17,21,17,16,10,19,10,12,2).line(12,17,12,22);
                break;
            case PALM:
                art.line(10,21).q(14,14,12,7).q(7,6,3,12).q(3,4,12,7).q(9,1,4,3).line(12,7).q(17,1,22,5)
                    .line(12,7).q(20,5,20,14).q(16,8,12,7).line(4,22,20,22);
                break;
            case SUNRISE:
                art.line(2,17,22,17).line(6,21,18,21).line(5,17).c(5,8,19,8,19,17).line(12,2,12,6)
                    .line(4,6,6,8).line(20,6,18,8).line(2,12,3,12).line(22,12,21,12);
                break;
            case SUNSET:
                art.line(2,17,22,17).line(5,21,19,21).line(4,17).c(4,7,20,7,20,17).line(12,2,12,8)
                    .line(9,5,12,8,15,5);
                break;
            case CANDLE:
                art.box(7,11,17,22,1).line(12,11,12,8).c(5,7,12,4,12,1).c(12,4,19,7,12,8)
                    .line(7,15,11,15,11,18,14,18,14,15,17,15);
                break;
            case SEED:
                art.line(12,21,12,12).q(2,12,2,4).q(12,4,12,12).line(12,16).q(12,7,22,7).q(22,16,12,16)
                    .line(5,22,19,22);
                break;
            case BUTTERFLY:
                art.line(12,9,12,19).line(12,12).c(1,-4,-2,11,7,13).c(0,18,8,25,12,16).c(16,25,24,18,17,13)
                    .c(26,11,23,-4,12,12).line(9,4,12,8,15,4);
                break;
            case BIRD:
                art.line(2,19,8,13,5,5,13,10).c(12,2,20,2,20,9).line(20,9,22,10,19,11).q(18,22,2,19)
                    .eye(17,7);
                break;
            case FISH:
                art.line(7,12).q(15,-1,22,12).q(15,25,7,12).line(7,12,2,6,2,18,7,12).eye(17,11);
                break;
            case LION:
                art.line(12,2,16,4,20,4,20,8,22,12,20,16,16,20,12,22,8,20,4,16,2,12,4,8,4,4,8,4,12,2)
                    .circle(12,12,6).eye(10,11).eye(14,11).line(11,14,12,15,13,14);
                break;
            case CAT:
                art.line(3,12,3,3,9,7,15,7,21,3,21,12).c(23,24,1,24,3,12).eye(8,12).eye(16,12)
                    .line(11,15,12,16,13,15).line(2,14,6,15).line(22,14,18,15);
                break;
            case PAW:
                art.oval(6,12,18,21).oval(2,8,5,13).oval(7,3,10,9).oval(14,3,17,9).oval(19,8,22,13);
                break;
            case SNAKE:
                art.oval(11,3,19,9).eye(16,6).line(19,6,22,6).line(13,9).c(-6,22,26,6,21,17)
                    .c(17,25,4,16,2,21);
                break;
            case HONEY:
                art.line(7,2,17,2,17,6,21,10,21,18,17,22,7,22,3,18,3,10,7,6,7,2).line(7,6,17,6)
                    .line(3,11,8,11,8,15,12,15,12,11,21,11);
                break;
            case APPLE:
                art.line(12,8).c(-6,0,5,26,12,21).c(19,26,30,0,12,8).q(12,2,18,2).q(18,7,12,8);
                break;
            case FOOD:
                art.line(3,3,3,8,9,8,9,3).line(6,3,6,21).line(19,21,19,3).q(13,7,14,14).line(14,14,19,14);
                break;
            case CAKE:
                art.box(3,10,21,21,2).line(7,10,7,6).line(12,10,12,5).line(17,10,17,6).eye(12,2).eye(7,3)
                    .eye(17,3).line(3,14).q(8,18,12,14).q(17,18,21,14);
                break;
            case WINE:
                art.line(6,2,18,2).c(24,20,0,20,6,2).line(12,16,12,22).line(7,22,17,22).line(5,8,19,8);
                break;
            case TEMPLE:
                art.line(2,10,12,3,22,10,2,10).line(5,10,5,19).line(10,10,10,19).line(14,10,14,19)
                    .line(19,10,19,19).line(2,21,22,21);
                break;
            case TRAIN:
                art.box(5,2,19,19,3).box(8,5,16,11,1).eye(9,15).eye(15,15).line(8,19,5,22).line(16,19,19,22);
                break;
            case BIKE:
                art.circle(6,16,4).circle(18,16,4).line(6,16,10,8,16,8,12,16,6,16).line(18,16,15,4,19,4)
                    .line(12,16,9,5).line(7,5,11,5);
                break;
            case BOAT:
                art.line(2,16,22,16,18,21,6,21,2,16).line(12,16,12,2,3,13,12,13).line(15,6,21,13,15,13,15,6);
                break;
            case ANCHOR:
                art.circle(12,5,3).line(12,8,12,22).line(7,11,17,11).line(3,15).q(12,28,21,15)
                    .line(3,19,3,15,7,15).line(17,15,21,15,21,19);
                break;
            case MAP:
                art.line(2,6,9,3,15,6,22,3,22,18,15,21,9,18,2,21,2,6).line(9,3,9,18).line(15,6,15,21);
                break;
            case PIN:
                art.line(12,22).c(-13,-4,37,-4,12,22).circle(12,10,3);
                break;
            case COMPASS:
                art.circle(12,12,10).line(16,6,14,14,8,18,10,10,16,6).line(10,10,14,14);
                break;
            case DOOR:
                art.line(3,22,21,22).line(5,22,5,3,19,3,19,22).line(5,3,14,6,14,22).eye(11,14);
                break;
            case WINDOW:
                art.box(3,3,21,21,2).line(12,3,12,21).line(3,12,21,12).line(6,9,9,6).line(15,18,18,15);
                break;
            case CASTLE:
                art.line(2,3,2,21,22,21,22,3,18,7,15,3,15,10,9,10,9,3,6,7,2,3).line(10,21,10,16)
                    .q(12,13,14,16).line(14,16,14,21);
                break;
            case MOVIE:
                art.box(2,5,14,19,2).line(14,10,22,6,22,18,14,14);
                break;
            case SCREEN:
                art.box(2,3,22,17,2).line(12,17,12,21).line(7,21,17,21);
                break;
            case SIGNAL:
                art.line(2,8).q(12,0,22,8).line(5,12).q(12,6,19,12).line(8,16).q(12,12,16,16)
                    .circle(12,19,1);
                break;
            case BATTERY:
                art.box(2,6,20,18,2).line(22,10,22,14).line(6,10,6,14).line(10,10,10,14).line(14,10,14,14);
                break;
            case BALLOON:
                art.oval(5,2,19,16).line(12,16,10,19,14,19,12,16).line(12,19).q(13,22,10,22);
                break;
            case KITE:
                art.line(12,2,20,8,12,18,4,8,12,2,12,18).line(4,8,20,8).line(12,18).q(11,23,5,21);
                break;
            case SEARCH:
                art.circle(10,10,7).line(15,15,22,22).line(6,10).q(6,6,10,6);
                break;
            case MAGIC:
                art.line(2,19,14,7,17,10,5,22,2,19).line(10,11,13,14).line(6,3,6,9).line(3,6,9,6)
                    .line(19,14,19,20).line(16,17,22,17).line(18,6,21,3);
                break;
            case BONE:
                art.line(7,13,13,7).c(10,2,19,0,18,6).c(25,5,22,14,17,11).line(17,11,11,17)
                    .c(14,22,5,25,6,18).c(-1,19,2,10,7,13);
                break;
            default: throw new IllegalArgumentException(symbol.name());
        }
        return art.path;
    }
}
