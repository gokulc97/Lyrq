package com.lyrq.motion;

import com.lyrq.orbit.LyricSymbol;
import java.util.Arrays;
import java.util.List;
import java.util.EnumSet;

/** Pure JVM coverage for the model used by both Android surfaces. Run with java -ea. */
public final class ChatMotionChecks {
    private static MotionTrack.Line line(String text, long start, long end) {
        return new MotionTrack.Line(text, start, end, null, null);
    }

    public static void main(String[] args) {
        MotionTrack.Line first = new MotionTrack.Line("Love again!", 500, 1700,
            new long[]{0,4,500,900, 5,10,900,1700},
            new long[]{0,4,500,900, 5,6,900,1100, 6,10,1100,1700});
        List<MotionTrack.Line> lines = Arrays.asList(
            line("♪",0,500), first, line("♪",1700,1800), line("",1800,1900),
            line("South",1900,2900), line("East",2900,3300),
            line("West",3300,3410), line("North",3410,3500), line("Sky",3500,4200)
        );
        MotionTrack track = new MotionTrack(lines);
        assert track.cards.size()==6;
        assert track.cards.get(0).symbol==LyricSymbol.HEART;
        EnumSet<MotionTrack.Kind> seen = EnumSet.noneOf(MotionTrack.Kind.class);
        for (MotionTrack.Card c : track.cards) {
            seen.add(c.kind);
            assert c.progress(c.line.start)==0 && c.progress(c.line.end)==1;
            assert c.confirmation() < c.line.end;
            assert c.enterMs <= 258;
        }
        assert seen.size()==6;
        assert track.indexAt(499)==-1 && track.indexAt(500)==0;
        assert track.gapStart(0)==1700 && track.gapEnd(0,4700)==1900;
        assert track.indexAt(4000)==5 && track.indexAt(1000)==0;
        assert track.gapStart(5)==4200 && track.gapEnd(5,4700)==4700;
        assert track.cards.get(track.indexAt(3301)).kind==MotionTrack.Kind.REPLY;
        Reveal line = new Reveal(first,"line");
        Reveal word = new Reveal(first,"word");
        Reveal syllable = new Reveal(first,"syllable");
        assert line.count==1 && line.ends[0]==11;
        assert word.count==2 && word.active(899)==0 && word.active(900)==1;
        assert word.ends[1]==11 && word.active(100)==-1;
        assert syllable.count==3 && syllable.active(1099)==1 && syllable.active(1100)==2;
        assert syllable.active(520)==0;
        MotionTrack.Line tamil = new MotionTrack.Line("மழை!", 0, 950, null,
            new long[]{0,1,0,310, 1,3,310,950});
        Reveal ta = new Reveal(tamil,"syllable");
        assert ta.count==2 && ta.ends[0]==1 && ta.ends[1]==4;
        MotionTrack.Line invalid = new MotionTrack.Line("One",0,600,
            new long[]{0,7,0,600},new long[]{0,2,5});
        assert new Reveal(invalid,"syllable").count==1;
        MotionTrack overlap = new MotionTrack(Arrays.asList(line("B",700,850),line("A",0,1200)));
        assert overlap.gapStart(1)==1200;
        MotionTrack silent = new MotionTrack(Arrays.asList(line("♪",0,7200)));
        assert silent.indexAt(1200)==-1 && silent.gapEnd(-1,0)==7200;
        assert MotionTrack.smooth(0)==0 && MotionTrack.smooth(1)==1;
        assert Math.abs(MotionTrack.spring(0))<.001f && MotionTrack.spring(1)==1;
        assert MotionTrack.spring(.7f)>1;
        System.out.println("Passed Chat Motion card, clock, gap and text checks.");
    }
}
