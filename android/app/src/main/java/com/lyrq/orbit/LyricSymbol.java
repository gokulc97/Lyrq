package com.lyrq.orbit;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Local word associations. Match whole tokens so "earth" never triggers "ear". */
public enum LyricSymbol {
    HEART(true, "heart hearts heartbeat heartbeats heartache heartbroken love loved loves loving lover lovers romance amor corazón coeur காதல் காதலே காதலா காதலி அன்பு அன்பே இதயம் இதயமே நெஞ்சம் நெஞ்சே மனசு uyire kaadhal kadhal anbe idhayam dil प्यार दिल"),
    MIC(true, "microphone mic sing sings sang singing singer voice voices shout shouting scream rap rapper பாடு பாடும் பாடி பாடல் பாடல்கள் பாடுகிறேன் குரல் குரலில் paadu kural गाना आवाज़"),
    MUSIC(false, "song songs music melody melodies tune tunes rhythm beat beats bass guitar piano இசை இசையில் இசையே ராகம் தாளம் isai raagam संगीत"),
    PAPER(false, "paper papers newspaper letter letters page pages book books story stories read write writing written note message காகிதம் கடிதம் கடிதங்கள் புத்தகம் கதை கவிதை எழுது kavithai kaditham"),
    PLANE(true, "plane planes airplane airplanes aeroplane flight flights airport fly flies flying flew soar wings விமானம் பற பறந்து பறவை பறக்கும் சிறகு சிறகுகள் paravai parakkum"),
    SPEAKER(false, "loud louder loudest loudly sound sounds volume noise noisy speaker speakers ஒலி சத்தம் சத்தமாக ஓசை oasai satham"),
    MOON(false, "moon moons moonlight moonlit midnight night nights nighttime tonight luna நிலா நிலவே நிலவு நிலவின் நிலவோ நிலாவே நிலவொளி இரவு இரவில் இரவே nila nilaa nilave nilavu iravu रात चाँद चांद"),
    EAR(true, "hear heard hearing hears listen listening listens ear ears கேள் கேட்க கேட்கிறேன் கேட்கும் காது காதில் kel kaadhu सुन"),
    ROAD(false, "road roads highway lane path way journey street streets ride drive driving roadtrip வழி வழியில் சாலை சாலையில் பாதை பயணம் தெரு தெருவில் vazhi paathai safar रास्ता"),
    RUN(false, "run runs running ran chase chasing rush escape race racing sprint ஓடு ஓடி ஓடும் ஓடுகிறேன் ஓட ஓடிவா odu odi odum"),
    WATER(false, "dry drops drop rain rainy raining raindrops raindrop water waters tears tear cry crying wet மழை மழையே மழையில் மழைத்துளி துளி கண்ணீர் நீர் தண்ணீர் mazhai mazhaiye kanneer बारिश पानी"),
    HAND(true, "hold holding holds held hand hands touch touched touching palms fingers reach stop wait கை கைகள் கையில் கையை தொடு பிடி பிடித்து பிடித்தேன் kai kaigal हाथ"),
    SUN(false, "sun sunlight sunshine sunny sunrise sunset morning daylight dawn day days golden சூரியன் சூரியனே காலை பகல் விடியல் sooriyan kaalai सूरज"),
    STAR(true, "star stars starlight starry shine shines shining sparkling sparkle bright galaxy space நட்சத்திரம் நட்சத்திரங்கள் விண்மீன் மின்னும் minnum चमक"),
    CLOUD(false, "cloud clouds cloudy sky skies heaven heavens dream dreams dreaming dreamer மேகம் மேகங்கள் வானம் வானில் வானமே கனவு கனவில் கனவுகள் megam vaanam kanavu आसमान सपना"),
    BOLT(true, "bolt lightning thunder electric electricity shock power energy storm storms thunderstorm மின்னல் இடி புயல் minnal बिजली"),
    FIRE(false, "fire flames flame burn burns burning burned heat hot smoke தீ தீயில் நெருப்பு அனல் theeyil neruppu आग"),
    FLOWER(true, "rose roses flower flowers bloom blossom garden petal petals பூ பூவே பூக்கள் மலர் மலர்கள் மலரே ரோஜா poove malar roja फूल"),
    EYE(true, "eye eyes see seeing seen saw sight look looking watch watching vision கண் கண்கள் கண்ணில் கண்ணே கண்களில் விழி விழிகள் பார்வை பார் kann kannil kangal vizhi आँख आँखें"),
    TIME(false, "time clock clocks hour hours minute minutes moment moments second seconds forever late yesterday tomorrow நேரம் காலம் காலமே நொடி நொடியில் நாளை neram kaalam समय वक़्त"),
    HOME(true, "home house houses door doors room வீடு வீட்டில் வாசல் veedu घर"),
    CITY(false, "city cities town skyline buildings downtown நகரம் ஊர் ஊரில் nagaram oor शहर"),
    SEA(true, "sea seas ocean oceans waves wave tide river rivers beach shore lake கடல் கடலில் அலை அலைகள் ஆறு நதி கரை kadal alai nadhi समंदर नदी"),
    LIGHT(false, "light lights glow streetlight streetlights lamp candle ஒளி விளக்கு வெளிச்சம் रोशनी"),
    PHONE(true, "call calls calling telephone phone ring ringing தொலைபேசி அழைப்பு"),
    SMILE(false, "smile smiles smiling happy happiness laugh laughing joy சிரி சிரிப்பு புன்னகை sirippu punnagai खुशी"),
    CROWN(true, "king queen crown prince princess royal throne ராஜா ராணி மன்னன் raja rani राजा रानी"),
    DIAMOND(false, "diamond diamonds gem crystal jewel jewels treasure வைரம் vairam"),
    CAR(true, "car cars taxi wheels automobile speed வேகம் கார்"),
    MOUNTAIN(false, "mountain mountains hill hills high higher climb climbing peak valley மலை மலைகள் உயரம்"),
    KEY(true, "key keys unlock secret secrets சாவி ரகசியம்"),
    CAMERA(false, "picture pictures photo photos camera photograph படம் புகைப்படம்"),
    LEAF(false, "leaf leaves green spring nature tree trees forest woods இலை மரம் காடு பச்சை"),
    WIND(true, "wind winds windy breeze air breath breathe breathing காற்று காற்றே காற்றில் தென்றல் மூச்சு kaatru kaatre thendral हवा"),
    CUP(false, "coffee tea drink drinks wine glass cup காபி தேநீர்"),
    DOWN(true, "down falling fall கீழே"),
    UP(false, "up above rise rising மேலே");

    public final boolean left;
    private final String words;
    private static final Pattern TOKEN = Pattern.compile("[\\p{L}\\p{M}]+");
    private static final Map<String, LyricSymbol> INDEX = new HashMap<>();

    static {
        for (LyricSymbol symbol : values()) {
            for (String word : symbol.words.split(" ")) INDEX.put(word, symbol);
        }
    }

    LyricSymbol(boolean left, String words) {
        this.left = left;
        this.words = words;
    }

    public static LyricSymbol match(String text) {
        Matcher tokens = TOKEN.matcher(text.toLowerCase(Locale.ROOT));
        LyricSymbol direction = null;
        while (tokens.find()) {
            LyricSymbol hit = INDEX.get(tokens.group());
            // A more specific noun takes precedence over a direction in line mode.
            if (hit == UP || hit == DOWN) direction = hit;
            else if (hit != null) return hit;
        }
        return direction;
    }
}
