package com.lyrq.orbit;

import java.text.Normalizer;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Local word associations. Match whole tokens so "earth" never triggers "ear". */
public enum LyricSymbol {
    HEART(true, "heart hearts heartbeat heartbeats heartache love loved loves loving lover lovers romance amor corazón coeur காதல் காதலே காதலா காதலி அன்பு இதயம் இதயமே நெஞ்சம் நெஞ்சே மனசு uyire kaadhal kadhal anbe idhayam dil प्यार दिल"),
    MIC(true, "microphone mic sing sings sang singing singer voice voices shout shouting scream rap rapper பாடு பாடும் பாடி பாடல் பாடல்கள் பாடுகிறேன் குரல் குரலில் paadu kural गाना आवाज़"),
    MUSIC(false, "song songs music melody melodies tune tunes rhythm beat beats bass இசை இசையில் இசையே ராகம் தாளம் isai raagam संगीत"),
    PAPER(false, "paper papers newspaper page pages book written note காகிதம் கடிதங்கள்"),
    PLANE(true, "plane planes airplane airplanes aeroplane flight flights airport flies flew soar விமானம் பற parakkum"),
    SPEAKER(false, "loud louder loudest loudly sound sounds volume noise noisy speaker speakers ஒலி சத்தம் சத்தமாக ஓசை oasai satham"),
    MOON(false, "moon moons moonlight moonlit midnight night nights nighttime tonight luna நிலா நிலவே நிலவு நிலவின் நிலவோ நிலாவே நிலவொளி இரவு இரவில் இரவே nila nilaa nilave nilavu iravu रात चाँद चांद"),
    EAR(true, "hear heard hearing hears listen listening listens ear ears கேள் கேட்க கேட்கிறேன் கேட்கும் காது காதில் kel kaadhu सुन"),
    ROAD(false, "road roads highway lane path way journey street streets ride drive driving roadtrip வழி வழியில் சாலை சாலையில் பாதை தெரு தெருவில் vazhi paathai safar रास्ता"),
    RUN(false, "run runs running ran chase chasing rush escape race racing sprint ஓடு ஓடி ஓடும் ஓடுகிறேன் ஓட ஓடிவா odu odi odum"),
    WATER(false, "dry drops drop raindrops raindrop water waters tear cry wet மழைத்துளி துளி கண்ணீர் நீர் தண்ணீர் kanneer बारिश पानी"),
    HAND(true, "hold holding holds held hand hands touch touched touching palms fingers reach கை கைகள் கையில் கையை தொடு பிடி பிடித்து பிடித்தேன் kai kaigal हाथ"),
    SUN(false, "sun sunlight sunshine sunny daylight day days golden சூரியன் சூரியனே பகல் sooriyan सूरज"),
    STAR(true, "star stars starlight starry shine shines shining sparkling sparkle bright நட்சத்திரம் நட்சத்திரங்கள் விண்மீன் மின்னும் minnum चमक"),
    CLOUD(false, "cloud clouds cloudy sky skies heavens dream dreams dreaming dreamer மேகம் மேகங்கள் வானம் வானில் வானமே கனவு கனவில் கனவுகள் megam vaanam kanavu आसमान सपना"),
    BOLT(true, "bolt lightning thunder electric electricity shock power energy storm storms thunderstorm மின்னல் இடி புயல் minnal बिजली"),
    FIRE(false, "fire flames flame burn burns burning burned heat hot smoke தீ தீயில் நெருப்பு அனல் theeyil neruppu आग"),
    FLOWER(true, "rose roses flower flowers bloom blossom garden petal petals பூ பூவே பூக்கள் மலர் மலர்கள் மலரே ரோஜா poove malar roja फूल"),
    EYE(true, "eye eyes see seeing seen saw sight look looking watch watching vision கண் கண்கள் கண்ணில் கண்ணே கண்களில் விழி விழிகள் பார்வை பார் kann kannil kangal vizhi आँख आँखें"),
    TIME(false, "time clock clocks hour hours minute minutes moment moments second seconds late yesterday நேரம் காலம் காலமே நொடி நொடியில் neram kaalam समय वक़्त"),
    HOME(true, "home house houses room வீடு வீட்டில் veedu घर"),
    CITY(false, "city cities town skyline buildings downtown நகரம் ஊர் ஊரில் nagaram oor शहर"),
    SEA(true, "sea seas ocean oceans waves wave tide river rivers lake கடல் கடலில் அலை அலைகள் ஆறு நதி கரை kadal alai nadhi समंदर नदी"),
    LIGHT(false, "light lights glow streetlight streetlights ஒளி வெளிச்சம் रोशनी"),
    PHONE(true, "call calls calling telephone phone ring ringing தொலைபேசி அழைப்பு"),
    SMILE(false, "smile smiles smiling happy happiness laugh laughing joy சிரி சிரிப்பு புன்னகை sirippu punnagai खुशी"),
    CROWN(true, "king queen crown prince princess royal throne ராஜா ராணி மன்னன் raja rani राजा रानी"),
    DIAMOND(false, "diamond diamonds gem crystal jewel jewels treasure வைரம் vairam"),
    CAR(true, "car cars taxi automobile கார்"),
    MOUNTAIN(false, "mountain mountains hill hills high higher climb climbing peak valley மலை மலைகள் உயரம்"),
    KEY(true, "key keys unlock secret secrets சாவி ரகசியம்"),
    CAMERA(false, "picture pictures photo photos camera photograph புகைப்படம்"),
    LEAF(false, "leaf leaves green nature இலை பச்சை"),
    WIND(true, "wind winds windy breeze air breath breathe breathing காற்று காற்றே தென்றல் மூச்சு kaatru kaatre thendral हवा"),
    CUP(false, "coffee tea drink glass cup காபி தேநீர்"),
    DOWN(true, "down falling fall கீழே"),
    UP(false, "up above rise rising மேலே"),
    FEAR(false, "scared scary fear fears afraid terrified terror panic frightened bayam acham பயம் பயமே அச்சம் பயந்து பயமாக பயமா"),
    GHOST(true, "creepy ghost ghosts haunt haunted haunting spirit spirits spooky pei பேய் பேய்கள் ஆவி திகில்"),
    SNOW(false, "chills chill chilled cold colder freezing frozen snow snowy ice icy winter kulir pani குளிர் குளிரும் பனி பனியே பனியில் பனிக்கட்டி"),
    SPIDER(true, "crawl crawls crawling spider spiders web webs silandhi சிலந்தி வலை தவழும் தவழ்ந்து"),
    SHADOW(false, "shadow shadows shade dark darkness darker nizhal nilal irul நிழல் நிழலே நிழலாய் இருள் இருட்டு"),
    PALETTE(true, "color colors colour colours colorful colourful paint painting painted art artist vannam niram நிறம் நிறங்கள் வண்ணம் வண்ணங்கள் ஓவியம் ஓவியமே சித்திரம்"),
    PAUSE(false, "pause paused pauses break still quiet silence silent calm mounam amaithi மௌனம் மவுனம் ஓய்வு இடைவேளை நில்"),
    PLAY(true, "play played playing plays start begin beginning aarambam தொடங்கு ஆரம்பம் விளையாடு விளையாட்டு"),
    REPEAT(false, "repeat repeats repeating again loop rounds thirumba meendum மீண்டும் மறுபடி மறுபடியும் திரும்ப திரும்பவும்"),
    CLICK(true, "click clicks clicking tap press mouse cursor சுட்டி சொடுக்கு தட்டு அழுத்து"),
    TRIP(false, "trip trips travel travels traveling travelling luggage bag suitcase payanam பயணம் பயணங்கள் பயணத்தில் பை சுற்றுலா"),
    DEVIL(true, "bad devil evil wicked demon demons hell monster satan paavam தீமை கெட்ட பிசாசு அரக்கன் சாத்தான் நரகம் பாவம்"),
    PULSE(false, "feel feels feeling feelings feelin alive life live living pulse blood உயிர் உயிரே உயிரும் உயிரில் வாழ்க்கை வாழ்வு உணர்வு உணர்கிறேன் இரத்தம் uyir vazhkai"),
    PAST(true, "past history memory memories remember remembered never nostalgia ninaivu நினைவு நினைவுகள் நினைவில் கடந்த நேற்று"),
    PRESENT(false, "present now today date calendar indru இன்று இன்றே இப்போது இப்போ நிகழ்காலம் நாள்"),
    FUTURE(true, "future destiny tomorrow ahead fate vidhi naalai விதி நாளை எதிர்காலம் வருங்காலம்"),
    LOCK(false, "caught catch trap trapped locked lock prison jail stuck poottu பூட்டு சிக்கி பிடிபட்டு சிறை"),
    PROMISE(true, "swear promise promises truth true trust loyal believe truthfully sathiyam unmai சத்தியம் வாக்கு உண்மை நம்பு"),
    OK(false, "ok okay alright yes fine sure aama sari ஆம் சரி ஆமாம் ஆமா நன்று நல்லது"),
    WOOFER(true, "woofer woofers subwoofer stereo radio boombox இசைப்பெட்டி வானொலி ஒலிபெருக்கி"),
    SAD(false, "sad sadness lonely alone sorrow hurt miss missing tears crying sogam thanimai சோகம் தனிமை தனியாக அழுகை அழுகிறேன் வருத்தம்"),
    ANGER(true, "angry anger mad rage furious fight fighting kovam கோபம் கோபமா சண்டை வெறி"),
    KISS(false, "kiss kisses kissed kissing lips lip mouth mutham idhazh முத்தம் முத்தங்கள் முத்தமிட இதழ் இதழ்கள் உதடு வாய்"),
    HEARTBREAK(true, "broken breakups breakup heartbreak heartbroken goodbye bye leave leaving gone pirivu பிரிவு பிரிந்து உடைந்த உடைந்து விடை போனாய்"),
    DANCE(false, "dance dances dancing dancer disco party groove aadum aadu நடனம் ஆடு ஆடும் ஆடி கொண்டாட்டம்"),
    HEADPHONES(true, "headphones earphones headset dj earphone காதணி ஹெட்போன் செவிப்பொறி"),
    GUITAR(false, "guitar guitars strings violin இசைக்கருவி கிதார் வீணை வயலின்"),
    PIANO(true, "piano keysong keyboard பியானோ விசைப்பலகை"),
    DRUM(false, "drum drums drumming drummer beatbox thaalam முரசு மேளம் தவில் பறை"),
    PERSON(true, "man boy guy he him boyfriends aan paiyan ஆண் அவன் இவன் பையன் மனிதன்"),
    WOMAN(false, "woman girl girls lady ladies she her girlfriend penne பெண் பெண்ணே பெண்ணின் பெண்கள் அவள் இவள்"),
    BABY(true, "baby babies babe child children kid kids little kutty kuzhanthai குழந்தை குழந்தைகள் குட்டி கண்ணா பாப்பா"),
    FAMILY(false, "family mother father mom dad mama papa parents amma appa ammaa அம்மா அப்பா தாய் தந்தை அன்னை குடும்பம் தாயே"),
    FRIENDS(true, "friend friends friendship buddy brother sister crew gang together pair two both nanba thozha நண்பா நண்பன் நண்பர்கள் தோழி தோழா நட்பு அண்ணா தம்பி அக்கா தங்கை இரண்டு சேர்ந்து"),
    THOUGHT(false, "think thoughts thinking thought question why how enna yen ஏன் எப்படி மனம் நினைத்து நினைக்கிறேன் நினைத்தேன்"),
    TALK(true, "talk talking say said tell telling words speak speaking chat whisper பேசு பேச பேசும் பேச்சு சொல் சொல்லு சொல்லி சொல்லும் வார்த்தை வார்த்தைகள் pesu sollu"),
    SLEEP(false, "sleep sleeping sleepy bed asleep rest thoongu thookam தூக்கம் தூங்கு தூங்கி உறக்கம் படுக்கை"),
    BELL(true, "wake awake alarm bell bells alert warning mani மணி மணியோசை எழுந்து எச்சரிக்கை"),
    RING(false, "rings wedding marriage marry married bride groom husband wife thaali மோதிரம் திருமணம் கல்யாணம் தாலி மனைவி கணவன்"),
    GIFT(true, "gifts gift presents surprise surprises parisu ஆச்சரியம்"),
    MONEY(false, "money cash rich dollar dollars rupees wealth price earn panam பணம் காசு செல்வம் ரூபாய் விலை"),
    BAG(true, "shopping shop store markets clothes market கடை சந்தை வாங்க வாங்கி ஆடை"),
    SHOES(false, "shoes shoe feet foot walk walking steps step kaal கால் கால்கள் பாதம் அடி நடை நடந்து செருப்பு காலணி"),
    GLASSES(true, "cool sunglasses glasses style fashion stylish beauty beautiful handsome azhagu அழகு அழகே அழகி அழகான கண்ணாடி"),
    HAT(false, "hat cap head hair face thalai முகம் முகமே முடி கூந்தல் தலை தொப்பி"),
    FLAG(true, "win winner winning victory flag country nation india vetri வெற்றி வென்றேன் நாடு கொடி இந்தியா"),
    TARGET(false, "aim goal goals target hit strike focus point marks இலக்கு குறி நோக்கம் வெல்ல"),
    DICE(true, "luck lucky chance game games gamble risk adhirshtam அதிர்ஷ்டம் ஆட்டம் சூதாட்டம் பகடை"),
    TROPHY(false, "champion best first number prize award பெருமை முதல் கோப்பை பரிசு சாம்பியன்"),
    SWORD(true, "sword blade knife warrior soldier battle war kill killer danger வாள் கத்தி வீரன் போர் யுத்தம் கொலை"),
    SHIELD(false, "strong stronger strength brave hero guard protect safe safety veeram தைரியம் வீரம் பலம் காப்பாற்று பாதுகாப்பு ஹீரோ"),
    PEACE(true, "peace freedom free peaceful harmony samaadhanam அமைதி சமாதானம் சுதந்திரம் விடுதலை"),
    CHAIN(false, "chain chains chained bind ties bond connection link இணைப்பு பந்தம் சங்கிலி பிணைப்பு"),
    CROSS(true, "no nope wrong hate stop end finish cancel cannot illa illai இல்லை இல்ல வேண்டாம் முடிவு வெறுப்பு தவறு"),
    INFINITY(false, "forever endless infinity infinite eternal eternity ever always enrum endrum என்றும் என்றுமே எப்போதும் முடிவில்லா நிரந்தரம்"),
    HOURGLASS(true, "wait waiting patience slowly slow delay kaathiru காத்து காத்திரு காத்திருக்கிறேன் மெதுவாக பொறுமை"),
    LIGHTBULB(false, "idea clever smart bulb mind brain அறிவு யோசனை எண்ணம் மூளை புத்தி"),
    BOOK(true, "books read reading story stories tale school learn study padippu பள்ளி கதை கதைகள் படி படிப்பு புத்தகம் நூல்"),
    PEN(false, "pen pencil ink write writing poem poetry poet signature kavithai எழுது எழுத்து பாடல்வரி கவிதை கவிஞன் பேனா"),
    MAIL(true, "mail email envelope message text letters letter kaditham கடிதம் செய்தி அஞ்சல் தகவல்"),
    WORLD(false, "earth world globe global planet land soil ground ulagam boomi மண் பூமி உலகம் உலகமே உலகில் உலகை பூமியில் தரை"),
    PLANET(true, "space universe galaxy cosmos saturn planets orbit விண்வெளி விண்ணில் விண் பிரபஞ்சம் கிரகம் சனி"),
    ROCKET(false, "rocket rockets launch blast fast faster speed rocketship வேகம் விரைவு ராக்கெட் ஏவுகணை வேகமாக"),
    RAINBOW(true, "rainbow rainbows hope magical vaanavil வானவில் நம்பிக்கை மாயம் மாயாஜாலம்"),
    RAIN(false, "rain raining rains rainy shower monsoon drizzle mazhai mazhaiye மழை மழையே மழையில் மழையும் தூறல் சாரல்"),
    UMBRELLA(true, "umbrella cover shelter under kudai குடை நிழற்குடை அடியில் கீழ்"),
    TREE(false, "tree trees wood woods forest jungle roots branch maram kaadu மரம் மரங்கள் மரத்தில் காடு காட்டில் காடுகள் வேர்"),
    PALM(true, "beach sand islands island shore summer holiday vacation மணல் தீவு கோடை கடற்கரை விடுமுறை"),
    SUNRISE(false, "dawn morning sunrise awaken kaalai vidiyal காலை விடியல் அதிகாலை பொழுது உதயம்"),
    SUNSET(true, "evening sunset dusk twilight maalai மாலை மாலையில் அந்தி சாயங்காலம்"),
    CANDLE(false, "candle candles candlelight diya lamp prayer pray god lord kovil kadavul கடவுள் இறைவா இறைவன் விளக்கு தீபம் மெழுகுவர்த்தி வேண்டுதல்"),
    SEED(true, "grow grows growing plant plants seed spring sprout புது செடி விதை வளர வளரும் தளிர் வசந்தம்"),
    BUTTERFLY(false, "butterfly butterflies wings flutter pattampoochi பட்டாம்பூச்சி வண்ணத்துப்பூச்சி சிறகு இறக்கை சிறகுகள்"),
    BIRD(true, "bird birds dove pigeon eagle parrot sparrow fly flying paravai kili பறவை பறவைகள் கிளி கிளியே குயில் குருவி கழுகு பறந்து"),
    FISH(false, "fish fishes swim swimming meen மீன் மீன்கள் நீந்து நீந்தி மீனே"),
    LION(true, "lion lions leo roar roaring singam சிங்கம் சிங்கமே சிங்கத்தின் சிம்மம் லியோ கர்ஜனை"),
    CAT(false, "cat cats kitten kitty meow poonai பூனை பூனையே பூனைக்குட்டி"),
    PAW(true, "dog dogs puppy paw animal pet wolf tiger panther wild beast nai puli நாய் நாய்கள் புலி ஓநாய் விலங்கு மிருகம்"),
    SNAKE(false, "snake snakes cobra poison toxic paambu பாம்பு நாகம் விஷம் நஞ்சு"),
    HONEY(true, "honey sweet sweets sugar candy darling thene இனிப்பு தேன் தேனே சர்க்கரை இனிமை அன்பே"),
    APPLE(false, "apple apples fruit fruits taste kani pazham கனியே கனி பழம் ஆப்பிள் சுவை"),
    FOOD(true, "food eat hungry eating hunger dinner rice soru பசி சாப்பாடு சோறு உணவு சாப்பிட"),
    CAKE(false, "cake cakes celebrate celebration birthday விழா பிறந்தநாள் கேக் கொண்டாடு பண்டிகை"),
    WINE(true, "wine drunk drinks alcohol bottle bar beer cheers மது குடி போதை கள்ளு பாட்டில்"),
    TEMPLE(false, "temple church mosque worship sacred holy heaven faith கோவில் கோயில் ஆலயம் புனிதம் சொர்க்கம்"),
    TRAIN(true, "train trains railway station rail metro ரயில் தொடர்வண்டி வண்டி ரயிலில்"),
    BIKE(false, "bike bicycle wheels cycling cycle சைக்கிள் மிதிவண்டி பைக்"),
    BOAT(true, "boat boats ship sail sailing kappal கப்பல் படகு ஓடம் கப்பலில்"),
    ANCHOR(false, "anchor port deep depth deepwater ஆழம் ஆழத்தில் துறைமுகம் நங்கூரம்"),
    MAP(true, "far away close near distance miles map across தூரம் தூரத்தில் அருகில் அருகே வரைபடம்"),
    PIN(false, "here there where place somewhere location enga ingu எங்கே எங்கு இங்கே இங்கு அங்கே அங்கு இடம்"),
    COMPASS(true, "direction north south east west around wander roaming திசை வடக்கு தெற்கு கிழக்கு மேற்கு சுற்றி"),
    DOOR(false, "door doors open opened entrance gate vaasal கதவு கதவை வாசல் திற திறந்து"),
    WINDOW(true, "windows window mirror reflection reflects சாளரம் ஜன்னல் பிரதிபலிப்பு கண்ணாடியில்"),
    CASTLE(false, "palace castle kingdom empire fort tower கோட்டை மாளிகை அரண்மனை ராஜ்யம்"),
    MOVIE(true, "film movie movies cinema scene video show படம் சினிமா திரைப்படம் காட்சி"),
    SCREEN(false, "tv television screen computer laptop online internet திரை கணினி தொலைக்காட்சி இணையம்"),
    SIGNAL(true, "signal wifi network connect connected சிக்னல் அலைவரிசை தொடர்பு"),
    BATTERY(false, "charge battery full empty low tired மின்சாரம் மின்கலம் சக்தி சோர்வு"),
    BALLOON(true, "balloon balloons float floating காற்றில் பலூன் மிதந்து மிதக்கும்"),
    KITE(false, "kite kites பட்டம் பட்டங்கள் பறக்கும் பறக்க"),
    SEARCH(true, "find found searching search seek seeking lost thedu தேடு தேடி தேடுகிறேன் தேடல் கண்டேன்"),
    MAGIC(false, "wish wishes wishing wonder magic miracle fairy கனவாய் விருப்பம் ஆசை ஆசைகள் அற்புதம் அதிசயம்"),
    BONE(true, "pain pains body bones skin bone wound wounds vali வலி வலிக்குது வலிகள் எலும்பு உடல் உடம்பு காயம்");

    public final boolean left;
    private final String words;
    private static final Pattern TOKEN = Pattern.compile("[\\p{L}\\p{M}\\p{N}]+(?:[’\'][\\p{L}\\p{M}\\p{N}]+)*");
    private static final Map<String, LyricSymbol> INDEX = new HashMap<>();

    static {
        for (LyricSymbol symbol : values()) {
            for (String word : symbol.words.split(" ")) INDEX.put(Normalizer.normalize(word, Normalizer.Form.NFC), symbol);
        }
    }

    LyricSymbol(boolean left, String words) {
        this.left = left;
        this.words = words;
    }

    /** Count actual lyric words. Only an icon chosen for display starts its cooldown. */
    public static final class Sequence {
        private int word;
        private final int[] nextAllowed = new int[values().length];

        public LyricSymbol next(String text) {
            Matcher tokens = TOKEN.matcher(Normalizer.normalize(text.toLowerCase(Locale.ROOT), Normalizer.Form.NFC));
            LyricSymbol selected = null;
            int selectedAt = 0;
            while (tokens.find()) {
                int position = word++;
                LyricSymbol hit = INDEX.get(tokens.group());
                if (hit == null || position < nextAllowed[hit.ordinal()]) continue;
                // Preserve the preference for specific imagery over directions in line mode.
                if (selected == null || selected == UP || selected == DOWN) {
                    selected = hit;
                    selectedAt = position;
                }
            }
            if (selected != null) nextAllowed[selected.ordinal()] = selectedAt + 3;
            return selected;
        }
    }
}
