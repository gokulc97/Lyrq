package com.lyrq.orbit;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;

/** Small original pictograms drawn in a 24-unit square. No emoji font dependency. */
public final class SymbolArt {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final Path[] outlines = new Path[LyricSymbol.values().length];

    public SymbolArt() {
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
    }

    private void stroke(float width) {
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(width);
    }

    private void fill() {
        paint.setStyle(Paint.Style.FILL);
    }

    private void trace(Canvas canvas) {
        canvas.drawPath(path, paint);
        path.rewind();
    }

    public void draw(Canvas c, LyricSymbol symbol, float x, float y, float size, int color, int alpha) {
        if (symbol == null || alpha <= 0) return;
        c.save();
        c.translate(x, y);
        c.scale(size / 24f, size / 24f);
        c.translate(-12, -12);
        paint.setColor(color);
        paint.setAlpha(alpha);
        fill();
        switch (symbol) {
            case HEART:
                path.moveTo(12, 22);
                path.cubicTo(7, 17, 1, 13, 1, 8);
                path.cubicTo(1, 2, 8, 0, 12, 5.5f);
                path.cubicTo(16, 0, 23, 2, 23, 8);
                path.cubicTo(23, 13, 17, 17, 12, 22);
                trace(c);
                break;
            case MIC:
                c.drawRoundRect(7, 1, 17, 15, 5, 5, paint);
                stroke(2);
                c.drawArc(4, 3, 20, 19, 0, 180, false, paint);
                c.drawLine(12, 19, 12, 23, paint);
                break;
            case MUSIC:
                c.drawCircle(5, 18, 4, paint);
                c.drawCircle(18, 15, 4, paint);
                path.moveTo(6, 18); path.lineTo(6, 4); path.lineTo(22, 1);
                path.lineTo(22, 15); path.lineTo(19, 15); path.lineTo(19, 6);
                path.lineTo(9, 8); path.lineTo(9, 18); trace(c);
                break;
            case PAPER:
                path.setFillType(Path.FillType.EVEN_ODD);
                path.addRoundRect(1, 3, 19, 21, 2, 2, Path.Direction.CW);
                path.addRect(4, 7, 16, 9, Path.Direction.CW);
                path.addRect(4, 11, 10, 17, Path.Direction.CW);
                path.addRect(6, 13, 8, 15, Path.Direction.CW);
                path.addRect(12, 11, 16, 13, Path.Direction.CW);
                path.addRect(12, 15, 16, 17, Path.Direction.CW);
                trace(c); path.setFillType(Path.FillType.WINDING);
                stroke(2); c.drawLine(22, 8, 22, 18, paint);
                c.drawArc(18, 16, 22, 20, 0, 90, false, paint);
                break;
            case PLANE:
                path.moveTo(1, 8); path.lineTo(4, 8); path.lineTo(6, 10);
                path.lineTo(10, 10); path.lineTo(7, 2); path.lineTo(10, 2);
                path.lineTo(16, 10); path.lineTo(20, 10);
                path.cubicTo(24, 10, 24, 14, 20, 14);
                path.lineTo(16, 14); path.lineTo(10, 22); path.lineTo(7, 22);
                path.lineTo(10, 14); path.lineTo(6, 14); path.lineTo(4, 16);
                path.lineTo(1, 16); path.lineTo(2, 12); trace(c);
                break;
            case SPEAKER:
                c.drawRoundRect(1, 8, 9, 16, 2, 2, paint);
                path.moveTo(5, 9); path.lineTo(14, 2); path.lineTo(14, 22);
                path.lineTo(5, 15); trace(c);
                stroke(2);
                c.drawArc(8, 7, 18, 17, -42, 84, false, paint);
                c.drawArc(4, 3, 22, 21, -42, 84, false, paint);
                break;
            case MOON:
                path.moveTo(9, 1); path.cubicTo(26, 2, 26, 22, 12, 23);
                path.quadTo(6, 23, 2, 17); path.cubicTo(10, 17, 14, 9, 9, 1);
                trace(c);
                break;
            case EAR:
                paint.setColor(0xFFFFC545); paint.setAlpha(alpha);
                path.moveTo(5, 11); path.cubicTo(2, -2, 22, -2, 20, 10);
                path.cubicTo(20, 14, 14, 16, 14, 20);
                path.cubicTo(12, 25, 6, 23, 6, 18); trace(c);
                paint.setColor(0xFFB36414); paint.setAlpha(alpha); stroke(1.7f);
                path.moveTo(9, 17); path.cubicTo(12, 16, 12, 11, 8, 11);
                path.cubicTo(7, 3, 18, 3, 17, 10); trace(c);
                break;
            case ROAD:
                stroke(2.4f);
                c.drawLine(5, 2, 2, 22, paint); c.drawLine(19, 2, 22, 22, paint);
                for (int i = 2; i < 22; i += 8) c.drawLine(12, i, 12, i + 3, paint);
                break;
            case RUN:
                c.drawCircle(16, 4, 3.1f, paint);
                stroke(3.4f);
                path.moveTo(3, 18); path.lineTo(8, 18); path.lineTo(13, 8);
                path.lineTo(18, 12); path.lineTo(22, 12);
                path.moveTo(13, 8); path.lineTo(8, 7); path.lineTo(5, 11);
                path.moveTo(11, 13); path.lineTo(16, 16); path.lineTo(17, 22);
                trace(c);
                break;
            case WATER:
                paint.setColor(0xFF29CFFF); paint.setAlpha(alpha);
                for (int i = 0; i < 3; i++) {
                    c.save(); c.translate(9, 10); c.rotate(i * 62 - 108);
                    path.moveTo(0, 0); path.cubicTo(-2, 3, -6, 10, 0, 11);
                    path.cubicTo(6, 10, 2, 3, 0, 0); trace(c); c.restore();
                }
                break;
            case HAND:
                c.drawRoundRect(3, 10, 17, 23, 6, 6, paint);
                stroke(3);
                for (int i = 0; i < 4; i++) c.drawLine(4.5f + 3.65f*i, 13, 4.5f + 3.65f*i,
                    i == 0 ? 6 : i == 1 ? 3 : i == 2 ? 2 : 4, paint);
                stroke(4); c.drawLine(14, 19, 21, 12, paint);
                break;
            case SUN:
                c.drawCircle(12, 12, 6, paint); stroke(2);
                for (int i = 0; i < 8; i++) {
                    c.drawLine(12, 3, 12, 1, paint); c.rotate(45, 12, 12);
                }
                break;
            case STAR:
                path.moveTo(12, 0);
                for (int i = 0; i < 10; i++) {
                    double a = (i + 1) * Math.PI / 5;
                    float r = i % 2 == 0 ? 5.6f : 12;
                    path.lineTo(12 + r * (float) Math.sin(a), 12 - r * (float) Math.cos(a));
                }
                trace(c);
                break;
            case CLOUD:
                c.drawCircle(6, 14, 5, paint); c.drawCircle(11, 10, 6, paint);
                c.drawCircle(18, 14, 5, paint); c.drawRect(6, 12, 18, 19, paint);
                break;
            case BOLT:
                path.moveTo(14, 0); path.lineTo(2, 14); path.lineTo(10, 14);
                path.lineTo(8, 24); path.lineTo(22, 9); path.lineTo(14, 9);
                trace(c);
                break;
            case FIRE:
                path.moveTo(11, 0); path.quadTo(18, 6, 16, 11); path.quadTo(19, 9, 19, 7);
                path.cubicTo(26, 19, 15, 23, 13, 23); path.quadTo(17, 18, 11, 13);
                path.quadTo(7, 19, 10, 23); path.cubicTo(-5, 16, 12, 9, 11, 0);
                trace(c);
                break;
            case FLOWER:
                for (int i = 0; i < 6; i++) {
                    c.drawOval(8.7f, 1, 15.3f, 10, paint); c.rotate(60, 12, 12);
                }
                break;
            case EYE:
                stroke(2.6f); path.moveTo(1.5f, 12); path.quadTo(12, -3, 22.5f, 12);
                path.quadTo(12, 27, 1.5f, 12); trace(c);
                fill(); c.drawCircle(12, 12, 4, paint);
                break;
            case TIME:
                stroke(2.5f); c.drawCircle(12, 12, 10, paint);
                path.moveTo(12, 6); path.lineTo(12, 12); path.lineTo(16, 15); trace(c);
                break;
            case HOME:
                path.moveTo(0, 11); path.lineTo(12, 1); path.lineTo(24, 11);
                path.lineTo(21, 11); path.lineTo(21, 22); path.lineTo(15, 22);
                path.lineTo(15, 15); path.lineTo(9, 15); path.lineTo(9, 22);
                path.lineTo(3, 22); path.lineTo(3, 11); trace(c);
                break;
            case CITY:
                c.drawRect(1, 11, 7, 22, paint); c.drawRect(9, 3, 15, 22, paint);
                c.drawRect(17, 8, 23, 22, paint); c.drawRect(11, 1, 13, 4, paint);
                break;
            case SEA:
                stroke(2.6f);
                for (int i = 6; i <= 18; i += 6) {
                    path.moveTo(2, i); path.cubicTo(10, i - 8, 14, i + 8, 22, i);
                }
                trace(c);
                break;
            case LIGHT:
                c.drawCircle(12, 9, 8, paint);
                c.drawRect(8, 14, 16, 18, paint); c.drawRoundRect(8, 20, 16, 23, 1, 1, paint);
                break;
            case PHONE:
                stroke(2.7f); c.drawRoundRect(5, 2, 19, 22, 2, 2, paint);
                c.drawLine(11, 18, 13, 18, paint);
                break;
            case SMILE:
                stroke(2.4f); c.drawCircle(12, 12, 10.5f, paint);
                c.drawArc(6, 6, 18, 18, 26, 128, false, paint);
                fill(); c.drawCircle(8, 9, 1.5f, paint); c.drawCircle(16, 9, 1.5f, paint);
                break;
            case CROWN:
                path.moveTo(1, 5); path.lineTo(7, 10); path.lineTo(12, 2);
                path.lineTo(17, 10); path.lineTo(23, 5); path.lineTo(20, 18);
                path.lineTo(4, 18); trace(c); c.drawRect(4, 20, 20, 22, paint);
                break;
            case DIAMOND:
                stroke(2); path.moveTo(2, 9); path.lineTo(7, 3); path.lineTo(17, 3);
                path.lineTo(22, 9); path.lineTo(12, 22); path.close();
                path.moveTo(2, 9); path.lineTo(22, 9); path.moveTo(8, 9);
                path.lineTo(12, 22); path.lineTo(16, 9); trace(c);
                break;
            case CAR:
                stroke(2.5f); path.moveTo(4, 12); path.lineTo(7, 5);
                path.lineTo(17, 5); path.lineTo(20, 12); trace(c);
                fill(); c.drawRoundRect(1, 11, 23, 18, 2, 2, paint);
                c.drawCircle(5, 18, 2.5f, paint); c.drawCircle(19, 18, 2.5f, paint);
                break;
            case MOUNTAIN:
                path.moveTo(0, 21); path.lineTo(10, 2); path.lineTo(15, 12);
                path.lineTo(18, 7); path.lineTo(24, 21); trace(c);
                break;
            case KEY:
                stroke(3); c.drawCircle(7, 8, 5, paint);
                c.drawLine(11, 12, 21, 22, paint); c.drawLine(18, 19, 21, 16, paint);
                break;
            case CAMERA:
                stroke(2.5f); c.drawRoundRect(2, 6, 22, 21, 3, 3, paint);
                c.drawCircle(12, 13, 4, paint); c.drawLine(9, 3, 15, 3, paint);
                break;
            case LEAF:
                path.moveTo(22, 1); path.quadTo(24, 25, 7, 20);
                path.lineTo(17, 8); path.lineTo(4, 18); path.quadTo(0, 4, 22, 1);
                trace(c); stroke(2); c.drawLine(2, 22, 8, 16, paint);
                break;
            case WIND:
                stroke(2.3f); path.moveTo(2, 8); path.lineTo(12, 8);
                path.cubicTo(18, 8, 16, 0, 11, 3); path.moveTo(2, 13); path.lineTo(19, 13);
                path.cubicTo(24, 13, 23, 6, 20, 7); path.moveTo(6, 18);
                path.lineTo(14, 18); path.quadTo(18, 19, 15, 22); trace(c);
                break;
            case CUP:
                c.drawRoundRect(2, 6, 17, 20, 4, 4, paint);
                stroke(2.4f); c.drawCircle(18, 12, 4, paint); c.drawLine(2, 23, 18, 23, paint);
                break;
            case DOWN:
            case UP:
                if (symbol == LyricSymbol.DOWN) c.rotate(180, 12, 12);
                stroke(3); c.drawLine(12, 3, 12, 21, paint);
                path.moveTo(4, 11); path.lineTo(12, 3); path.lineTo(20, 11); trace(c);
                break;
            default:
                stroke(2f);
                int index = symbol.ordinal();
                if (outlines[index] == null) outlines[index] = SymbolOutlines.make(symbol);
                c.drawPath(outlines[index], paint);
        }
        c.restore();
    }
}
