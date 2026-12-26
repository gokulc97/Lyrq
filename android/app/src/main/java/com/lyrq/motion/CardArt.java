package com.lyrq.motion;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.text.TextPaint;
import android.text.TextUtils;

import com.lyrq.orbit.LyricSymbol;
import com.lyrq.orbit.SymbolArt;
import static com.lyrq.motion.MotionTrack.clamp;
import static com.lyrq.motion.MotionTrack.smooth;
import static com.lyrq.motion.MotionTrack.spring;

/** Vector artwork in a 360-unit column. All shaders and text measures belong to a cached card. */
final class CardArt {
    static final int BLUE = 0xff136adb;
    static final int PAPER = 0xff121317;
    private static final int WHITE = Color.WHITE;
    private static final int MUTED = 0xffb7b8c0;
    private static final int[] PINS = {0xffab62ff, 0xff1cc4cf, 0xffff8b39, 0xfffc5381};

    final MotionTrack.Card card;
    final MotionText text;
    final float w, h, left;
    private final float th;
    private final SymbolArt icons;
    private final int accent;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint label = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
    private final Path path = new Path();
    private final RectF rect = new RectF();
    private final Matrix drift = new Matrix();
    private final String caption;
    private Shader surface, blueWash, pinkWash;
    private final String timeLabel;

    CardArt(MotionTrack.Card card, String mode, Typeface face, float em, String artist,
            String subtitle, SymbolArt icons, boolean dark) {
        this.card = card;
        this.icons = icons;
        long seconds = Math.max(0, card.line.start / 1000);
        timeLabel = seconds/60 + ":" + (seconds%60 < 10 ? "0" : "") + seconds%60;
        MotionTrack.Kind kind = card.kind;
        boolean pastel = kind == MotionTrack.Kind.PASTEL;
        boolean cash = kind == MotionTrack.Kind.CASH;
        boolean reply = kind == MotionTrack.Kind.REPLY;
        boolean voice = kind == MotionTrack.Kind.VOICE;
        float room = 315;
        switch (kind) {
            case VOICE: room = 287; break;
            case MAP: room = 261; em *= .95f; break;
            case PAY: room = 273; em *= card.line.text.length() < 17 ? 1.42f : 1.07f; break;
            case REPLY: room = 276; break;
            case CASH: room = 244; em *= card.line.text.length() < 13 ? 1.62f : 1.03f; break;
            case PASTEL: room = 231; em *= .85f; break;
        }
        int paper = reply ? BLUE : pastel ? 0xffdab9f2 : voice && dark ? 0xfff5f5fa : PAPER;
        text = new MotionText(card.line, mode, face, em, room, cash, paper, pastel || (voice && dark));
        th = text.layout.getHeight();
        float tw = text.layout.getWidth();
        w = reply ? tw + 31 : cash ? Math.max(248, tw+36) : pastel ? Math.max(222, tw+40) :
            kind == MotionTrack.Kind.PAY ? 360 : 344;
        left = reply || cash ? 360 - w : (360-w)/2;
        switch (kind) {
            case VOICE: h = Math.max(92, th + 66); break;
            case MAP: h = Math.max(143, th + 116); break;
            case PAY: h = Math.max(88, th + 47); break;
            case REPLY: h = th + 17; break;
            case CASH: h = Math.max(124, th + 65); break;
            default: h = Math.max(141, th + 58);
        }
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        label.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        label.setTextSize(kind == MotionTrack.Kind.PAY ? 14 : 12.5f);
        String value = kind == MotionTrack.Kind.PAY ? (artist.isEmpty() ? "Pay" : "Pay " + artist) : subtitle;
        caption = TextUtils.ellipsize(value, label, 248, TextUtils.TruncateAt.END).toString();
        accent = voice ? (card.symbol == LyricSymbol.HEART ? 0xff45dd92 :
            card.symbol == LyricSymbol.FIRE || card.symbol == LyricSymbol.EYE ? 0xff5edcff :
            card.index % 3 == 0 ? 0xffbf89ff : 0xff60dafe) : PINS[card.index % PINS.length];
        if (pastel) {
            blueWash = new RadialGradient(.18f*w, h, w*.78f, 0xff85ccff, 0x0085ccff, Shader.TileMode.CLAMP);
            pinkWash = new RadialGradient(w*.94f, h*.64f, w*.62f, 0xffff82b4, 0x00ff82b4, Shader.TileMode.CLAMP);
            surface = new RadialGradient(w*.51f, h*.2f, w*.66f, 0xffb79af3, 0xffe3eefc, Shader.TileMode.CLAMP);
        } else if (!voice && !reply) {
            surface = new LinearGradient(0, 0, w, h, cash ? 0xff121319 : 0xff1a1b21,
                cash ? 0xff060609 : 0xff0e0e12, Shader.TileMode.CLAMP);
        }
    }

    private Paint fill(int color) {
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(color);
        return paint;
    }

    private Paint stroke(int color, float width) {
        fill(color);
        paint.setStrokeWidth(width);
        paint.setStyle(Paint.Style.STROKE);
        return paint;
    }

    private void label(Canvas c, String value, float x, float baseline, float size, int color) {
        label.setColor(color);
        label.setTextSize(size);
        c.drawText(value, x, baseline, label);
    }

    private void paper(Canvas c, float radius) {
        fill(WHITE).setShader(surface);
        c.drawRoundRect(0, 0, w, h, radius, radius, paint);
        c.drawRoundRect(.5f, .5f, w-.5f, h-.5f, radius, radius, stroke(0x38c7c9de, 1f));
    }

    private void ring(Canvas c, float radius, float phase) {
        if (phase <= 0 || phase >= 1) return;
        float out = 10 * (1 - (1-phase)*(1-phase)*(1-phase));
        stroke(0xff689bff, 1.5f).setAlpha(Math.round(202 * clamp(phase*7) * (1 - smooth(phase))));
        c.drawRoundRect(-out, -out, w+out, h+out, radius+out, radius+out, paint);
    }

    private void tick(Canvas c, float x, float y, float r, int color) {
        path.rewind();
        path.moveTo(x-r*.51f, y);
        path.lineTo(x-r*.14f, y+r*.39f);
        path.lineTo(x+r*.54f, y-r*.43f);
        c.drawPath(path, stroke(color, r*.18f));
    }

    private void person(Canvas c, float x, float y, float r, int color) {
        c.drawCircle(x, y-r*.47f, r*.43f, fill(color));
        c.drawArc(x-r*.9f, y+r*.1f, x+r*.9f, y+r*1.48f, 180, 180, true, paint);
    }

    // Sleep through held words. Wake for the next boundary, or keep drawing
    // while the card, progress pill, pin, check, ripple, or current unit moves.
    long nextFrame(long now, boolean motion) {
        int i = text.reveal.active(now);
        long next = i+1 < text.reveal.count ? text.reveal.starts[i+1] : Long.MAX_VALUE;
        if (!motion) return now < card.confirmation() ? Math.min(next, card.confirmation()) : next;
        if (i >= 0 && now < text.reveal.starts[i]+text.reveal.liftMs(i)) return now;
        long enter = card.enterMs;
        switch (card.kind) {
            case VOICE: enter = card.confirmation()-card.line.start+132; break;
            case MAP: case PAY: enter = 425; break;
            case PASTEL: enter = 750; break;
            case REPLY:
                long pulse = Math.max(text.reveal.starts[text.reveal.count-1], card.line.start+170);
                if (now < pulse) next = Math.min(next,pulse);
                else if (now < pulse+285) return now;
                break;
            default: break;
        }
        if (now < card.line.start+enter) return now;
        if (card.kind == MotionTrack.Kind.PAY || card.kind == MotionTrack.Kind.CASH) {
            if (now < card.confirmation()) return Math.min(next,card.confirmation());
            if (now < card.confirmation()+132) return now;
        }
        return next;
    }

    void draw(Canvas c, long now, boolean motion) {
        long age = now - card.line.start;
        float done = motion ? clamp((now-card.confirmation()) / 132f) : now >= card.confirmation() ? 1f : 0f;
        switch (card.kind) {
            case VOICE:
                voice(c, now, done, motion);
                break;
            case MAP:
                map(c, age, motion);
                text.draw(c, 14, 87, now, motion);
                break;
            case PAY:
                paper(c, 23);
                if (motion) ring(c, 23, (age-135)/285f);
                label(c, caption, 16, (h-th)/2 + 2, 14, MUTED);
                text.draw(c, 16, (h-th)/2+7, now, motion);
                confirm(c, done, false);
                break;
            case REPLY:
                float r = Math.min(24, h/2);
                c.drawRoundRect(0, 0, w, h, r, r, fill(BLUE));
                path.rewind();
                path.moveTo(w-23, h-10);
                path.lineTo(w-6, h-19);
                path.quadTo(w-7, h-2, w+2, h+3);
                path.quadTo(w-9, h+3, w-23, h-10);
                c.drawPath(path, paint);
                if (motion) {
                    long beat = text.reveal.starts[text.reveal.count-1];
                    ring(c, r, (now-Math.max(beat, card.line.start+170))/285f);
                }
                text.draw(c, 15, 8, now, motion);
                break;
            case CASH:
                paper(c, 17);
                c.drawRoundRect(15, 14, 31, 30, 4, 4, fill(WHITE));
                label(c, "$", 19, 26.5f, 13, PAPER);
                label(c, "Cash", 35, 27.5f, 16, WHITE);
                confirm(c, done, true);
                text.draw(c, (w-text.layout.getWidth())/2, (h-th)/2+14, now, motion);
                break;
            case PASTEL:
                pastel(c, age, motion);
                text.draw(c, 18, (h-th)/2 + 6, now, motion);
                break;
        }
    }

    private void confirm(Canvas c, float done, boolean cash) {
        float x = w - (cash ? 24 : 33);
        float y = cash ? 22 : h/2 - 8*smooth(done);
        float radius = cash ? 10 : 16;
        if (done < .5f) {
            if (cash) person(c, x, y, radius*(1-2*done), MUTED);
            else {
                c.drawCircle(x, y, radius, stroke(0xff5298ff, 2));
                c.drawLine(x-7, y, x+3, y, paint);
                c.drawLine(x-1, y-4, x+3, y, paint);
                c.drawLine(x-1, y+4, x+3, y, paint);
                c.drawLine(x+6, y-5, x+6, y+5, paint);
            }
        }
        if (done > 0) {
            radius *= spring(done);
            c.drawCircle(x, y, radius, fill(cash ? 0xff4ae18a : 0xff267eff));
            tick(c, x, y, radius, cash ? 0xff124732 : WHITE);
            if (!cash) {
                int alpha = Math.round(255 * smooth(done));
                label(c, "Done", x-15.5f, y+30, 12.5f, (alpha<<24) | 0xe4e4ea);
            }
        }
    }

    private void voice(Canvas c, long now, float done, boolean motion) {
        float cy = (h-57)/2;
        if (card.symbol != null) icons.draw(c, card.symbol, 19, cy, 29, accent, 255);
        else person(c, 19, cy, 14, accent);
        text.draw(c, 46, cy-th/2, now, motion);
        rect.set(0, h-44, w, h);
        path.rewind();
        path.addRoundRect(rect, 22, 22, Path.Direction.CW);
        c.drawPath(path, fill(0xff121724));
        c.save();
        c.clipPath(path);
        c.drawRect(0, h-44, w*card.progress(now), h, fill((accent & 0xffffff) | 0x61000000));
        c.restore();
        float x = w/2 - 29;
        if (done < .42f) {
            for (int i=0; i<5; i++) {
                float dy = 9-3*Math.abs(i-2);
                c.drawLine(x+i*3, h-22-dy, x+i*3, h-22+dy, stroke(WHITE, 1.7f));
            }
            label(c, timeLabel, x+19, h-17, 14, WHITE);
        } else {
            tick(c, x+6, h-22, 11*spring(done), WHITE);
            label(c, "Done", x+18, h-17, 14, WHITE);
        }
    }

    private void map(Canvas c, long age, boolean motion) {
        paper(c, 21);
        c.save();
        path.rewind();
        rect.set(0, 0, w, h);
        path.addRoundRect(rect, 21, 21, Path.Direction.CW);
        c.clipPath(path);
        c.clipRect(0, 0, w, 81);
        c.drawColor(0xff292857);
        c.drawOval(94, -40, 466, 116, fill(0xff1d4248));
        c.drawOval(66, 28, 410, 168, fill(0xff44405f));
        path.rewind();
        path.moveTo(-2, 55);
        path.cubicTo(78, 51, 146, 4, 240, 21);
        path.lineTo(354, 45);
        c.drawPath(path, stroke(0xff9293b4, 3));
        c.translate(0, 6);
        c.drawPath(path, stroke(0xff8485a9, 1.8f));
        for (int i=0; i<5; i++) {
            c.drawLine(68+i*17, 79, 168+i*27, 35, stroke(0xff656084, 1));
            c.drawLine(239, 40+i*7, 344, 67+i*8, paint);
        }
        for (int tower=0; tower<3; tower++) {
            int x=149+tower*36;
            c.drawRect(x, 1, x+22, 34, fill(0xff403c66));
            c.drawRect(x, 1, x+16, 37, fill(0xff64658a));
            for(int y=5;y<37;y+=5) c.drawLine(x+2,y,x+13,y,stroke(0xffa1a6ce,1));
        }
        c.drawRoundRect(140,-7,256,3,5,5,fill(0xffa0a4bd));
        c.restore();
        label(c, "Maps", 11, 72, 11, WHITE);
        float p = motion ? spring((age-125)/265f) : 1;
        if (p > 0) {
            float x = w*.61f;
            c.drawOval(x-19, 57, x+19, 69, stroke(0x99ffffff, 1.2f));
            c.save();
            c.translate(x, 63-22*(1-p));
            c.scale(p, p);
            path.rewind();
            path.moveTo(0, 0);
            path.cubicTo(-4,-10,-16,-14,-16,-23);
            path.cubicTo(-16,-44,16,-44,16,-23);
            path.cubicTo(16,-14,4,-10,0,0);
            c.drawPath(path, fill(accent));
            icons.draw(c, LyricSymbol.MUSIC, 0, -23, 16, WHITE, 255);
            c.restore();
        }
        int opacity = motion ? Math.round(255*smooth((age-230)/140f)) : 255;
        int tint = (opacity<<24) | 0xb7b8c2;
        path.rewind();
        path.moveTo(14,h-16);
        path.lineTo(25,h-21);
        path.lineTo(20,h-10);
        path.lineTo(19,h-15);
        c.drawPath(path, fill(tint));
        label(c, caption, 30, h-11, 12.5f, tint);
        float y=81+(h-81)/2;
        c.drawRoundRect(w-57,y-6,w-42,y+5,2,2,stroke(WHITE,1.6f));
        c.drawLine(w-56,y-2,w-43,y-2,paint);
        label(c, "Pay", w-38, y+5, 14, WHITE);
    }

    private void pastel(Canvas c, long age, boolean motion) {
        float p = motion ? smooth((age-130)/620f) : 1;
        c.drawRoundRect(0, 0, w, h, 10, 10, fill(0xffe3eefc));
        drift.setTranslate((1-p)*22, 0);
        pinkWash.setLocalMatrix(drift);
        paint.setAlpha(Math.round(p * 255));
        paint.setShader(surface);
        c.drawRoundRect(0, 0, w, h, 10, 10, paint);
        paint.setShader(blueWash);
        c.drawRoundRect(0, 0, w, h, 10, 10, paint);
        paint.setShader(pinkWash);
        c.drawRoundRect(0, 0, w, h, 10, 10, paint);
        c.drawLine(w-27,h-14,w-15,h-26,stroke(0xbcffffff,1.7f));
        c.drawLine(w-15,h-26,w-15,h-17,paint);
        c.drawLine(w-15,h-26,w-24,h-26,paint);
        c.drawLine(16,16,27,27,stroke(0x55263560,1.7f));
        c.drawLine(16,16,16,24,paint);
        c.drawLine(16,16,24,16,paint);
    }
}
