// Regular passengers' stories, daily targets and the auto owner's rent.
// Lines are [Devanagari for the voice, Hinglish for the subtitle].
import { PLACES } from './map.js';

export const RENT = 150;
export const DEBT_LIMIT = 300;

export const STORIES = [
  {
    id: 'ankit', name: 'Ankit', title: 'Ankit ka MPPSC', who: 'passenger', look: 'student',
    perk: 'Lucky keychain: tips are 50% bigger',
    chapters: [
      {
        title: 'Pehli class', from: 'newmkt', to: 'mp2', hours: [7, 11], pace: 0.9, bonus: 60,
        ask: ['भैया, आज कोचिंग का पहला दिन है! एम.पी. नगर, जल्दी।', 'Bhaiya, aaj coaching ka pehla din hai! MP Nagar, jaldi.'],
        mid: ['पापा ने कहा है, इस बार अफ़सर बन के ही आना।', 'Papa ne kaha hai, is baar afsar ban ke hi aana.'],
        win: ['टाइम पे पहुँचा दिया! कल फिर मिलेंगे।', 'Time pe pahuncha diya! Kal phir milenge.'],
        lose: ['पहले ही दिन लेट... कोई बात नहीं।', 'Pehle hi din late... koi baat nahi.'],
      },
      {
        title: 'Exam ka din', from: 'arera2', to: 'station', hours: [7, 11], pace: 0.85, noRed: true, bonus: 120,
        ask: ['भैया, सेंटर स्टेशन के पास है। देर हुई तो साल गया! पर सिग्नल मत तोड़ना।', 'Bhaiya, centre station ke paas hai. Der hui to saal gaya! Par signal mat todna.'],
        mid: ['संविधान का अनुच्छेद... अरे, सब भूल रहा हूँ।', 'Samvidhaan ka anuchched... arre, sab bhool raha hoon.'],
        win: ['पहुँच गए! आपकी दुआ चाहिए।', 'Pahunch gaye! Aapki dua chahiye.'],
        lose: ['गेट बंद हो जाएगा... अगली बार।', 'Gate band ho jayega... agli baar.'],
      },
      {
        title: 'Result', from: 'mp2', to: 'vip2', hours: [16.5, 21], minMood: 0.7, bonus: 200,
        ask: ['भैया, प्रीलिम्स निकल गया!! तालाब ले चलो, आराम से।', 'Bhaiya, prelims nikal gaya!! Talaab le chalo, aaraam se.'],
        mid: ['सबसे पहले आपको बता रहा हूँ, घर पे बाद में।', 'Sabse pehle aapko bata raha hoon, ghar pe baad mein.'],
        win: ['ये चाबी का छल्ला रखिए, लकी है।', 'Ye chaabi ka chhalla rakhiye, lucky hai.'],
        lose: ['झटकों में मिठाई ही गिर गई, भैया।', 'Jhatkon mein mithai hi gir gayi, bhaiya.'],
      },
    ],
  },
  {
    id: 'rukhsana', name: 'Rukhsana appa', title: 'Sana ki shaadi', who: 'lady', look: 'lady',
    perk: 'Family recommendation: meter fares pay 10% more',
    chapters: [
      {
        title: 'Zari batua', from: 'chowk', to: 'newmkt', hours: [11, 17], minMood: 0.6, bonus: 70,
        ask: ['भैया, बिटिया की शादी है। न्यू मार्केट चलो, ख़रीदारी करनी है।', 'Bhaiya, bitiya ki shaadi hai. New Market chalo, kharidari karni hai.'],
        mid: ['चौक से बटुए ले लिए, अब साड़ी बाकी है।', 'Chowk se batue le liye, ab saree baaki hai.'],
        win: ['आप अच्छा चलाते हो। कार्ड बाँटने भी आप ही चलना।', 'Aap accha chalate ho. Card baantne bhi aap hi chalna.'],
        lose: ['अरे, सारा सामान बिखर गया!', 'Arre, saara saamaan bikhar gaya!'],
      },
      {
        title: 'Dawat ke card', from: 'jumerati', to: 'taj', hours: [15, 20], pace: 1, bonus: 100,
        ask: ['पहला कार्ड बड़े मामू को, ताज-उल-मसाजिद के पास। मग़रिब से पहले।', 'Pehla card bade mamu ko, Taj-ul-Masajid ke paas. Maghrib se pehle.'],
        mid: ['पूरे पुराने शहर को बुलाया है, खाँ।', 'Poore puraane sheher ko bulaya hai, khan.'],
        win: ['वक़्त पे पहुँच गए। शुक्रिया भैया।', 'Waqt pe pahunch gaye. Shukriya bhaiya.'],
        lose: ['मामू निकल गए। कल फिर आना पड़ेगा।', 'Mamu nikal gaye. Kal phir aana padega.'],
      },
      {
        title: 'Vidaai ki raat', from: 'itwara', to: 'lalghati', hours: [19, 24], minMood: 0.8, noRed: true, bonus: 220,
        ask: ['शादी का हॉल लालघाटी पे है। मिठाई के डिब्बे हैं, बहुत सँभाल के।', 'Shaadi ka hall Lalghati pe hai. Mithai ke dibbe hain, bahut sambhaal ke.'],
        mid: ['आज बिटिया विदा होगी... तालाब भी चुप सा लग रहा है।', 'Aaj bitiya vida hogi... talaab bhi chup sa lag raha hai.'],
        win: ['आप भी खाना खाके जाना। घर के आदमी हो अब।', 'Aap bhi khana khake jaana. Ghar ke aadmi ho ab.'],
        lose: ['मिठाई का कचूमर निकल गया, खाँ।', 'Mithai ka kachoomar nikal gaya, khan.'],
      },
    ],
  },
  {
    id: 'chacha', name: 'Chacha jaan', title: 'Purana Bhopal', who: 'passenger', look: 'elder',
    perk: "Chacha speaks to Seth ji: your rent is halved",
    chapters: [
      {
        title: 'Shaam ki sair', from: 'moti', to: 'boat', hours: [16, 19], minMood: 0.75, bonus: 60,
        ask: ['बेटा, बोट क्लब ले चलो। धीरे, हड्डियाँ पुरानी हैं।', 'Beta, Boat Club le chalo. Dheere, haddiyan purani hain.'],
        mid: ['हमारे ज़माने में यहाँ ताँगे चलते थे, मियाँ।', 'Hamaare zamaane mein yahan taange chalte the, miyan.'],
        win: ['बड़े आराम से लाए। तुम्हारे अब्बा भी ऐसे ही थे।', 'Bade aaraam se laaye. Tumhare abba bhi aise hi the.'],
        lose: ['मेरी कमर गई, बेटा!', 'Meri kamar gayi, beta!'],
      },
      {
        title: 'Subah ki namaz aur poha', from: 'chowk', to: 'kamla', hours: [5.5, 9.5], minMood: 0.75, bonus: 90,
        ask: ['सुबह की सैर, कमला पार्क। रास्ते में पोहा-जलेबी की बात करेंगे।', 'Subah ki sair, Kamla Park. Raaste mein poha-jalebi ki baat karenge.'],
        mid: ['रानी कमलापति का घाट है ये। पढ़ा है कभी?', 'Rani Kamlapati ka ghat hai ye. Padha hai kabhi?'],
        win: ['वाह। लो, जलेबी तुम्हारे लिए।', 'Waah. Lo, jalebi tumhare liye.'],
        lose: ['इतने झटके! जलेबी टूट गई।', 'Itne jhatke! Jalebi toot gayi.'],
      },
      {
        title: 'Aakhri nazara', from: 'kamla', to: 'vip2', hours: [16.5, 19], minMood: 0.85, noRed: true, bonus: 180,
        ask: ['आज बेगम की बरसी है। उन्हें तालाब का सूरज पसंद था। ले चलो।', 'Aaj Begum ki barsi hai. Unhe talaab ka sooraj pasand tha. Le chalo.'],
        mid: ['पचास साल इसी सड़क पे साथ आए हम दोनों।', 'Pachaas saal isi sadak pe saath aaye hum dono.'],
        win: ['जज़ाक अल्लाह, बेटा। सेठ से मैं बात कर लूँगा।', 'Jazak Allah, beta. Seth se main baat kar loonga.'],
        lose: ['सूरज डूब गया... फिर कभी।', 'Sooraj doob gaya... phir kabhi.'],
      },
    ],
  },
];

export const placeById = (id) => PLACES.find((p) => p.id === id);
export const clockText = (h) => {
  const hh = Math.floor(h % 24);
  return `${((hh + 11) % 12) + 1}${h % 1 ? ':30' : ''} ${hh < 12 ? 'AM' : 'PM'}`;
};

/** Saved progress for one story: {ch: chapters finished, retry: first day it may be offered again} */
export function progress(state, story) {
  return (state.story[story.id] ||= { ch: 0, retry: 1 });
}
export const finished = (state, id) => (state.story[id]?.ch || 0) >= STORIES.find((s) => s.id === id).chapters.length;

/** The chapter that can be picked up right now, or null. */
export function openChapter(state, story) {
  const p = progress(state, story);
  const c = story.chapters[p.ch];
  return c && state.day >= p.retry && state.hour >= c.hours[0] && state.hour < c.hours[1] ? c : null;
}

export const rentDue = (state) => (finished(state, 'chacha') ? RENT / 2 : RENT);

/** Three targets for the day; they grow a little as days pass. */
export function dailyGoals(day) {
  const tier = Math.min(day - 1, 6);
  return [
    { key: 'earned', label: `Earn ₹${250 + tier * 40}`, need: 250 + tier * 40, reward: 60 },
    { key: 'trips', label: `Complete ${4 + Math.floor(tier / 2)} rides`, need: 4 + Math.floor(tier / 2), reward: 50 },
    day % 2
      ? { key: 'five', label: 'Get 2 five-star rides', need: 2, reward: 70 }
      : { key: 'clean', label: 'Finish 3 rides without a red light or crash', need: 3, reward: 70 },
  ];
}
export function todayLog(state) {
  if (state.daily?.day !== state.day) state.daily = { day: state.day, earned: 0, trips: 0, five: 0, clean: 0, done: [] };
  return state.daily;
}
