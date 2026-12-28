// Every sample word on the site, grouped by niche. The creators and the viewers are invented.
// REVIEW marks Hindi and Tamil that a native reader has not checked yet. What a line means follows the mark.
//
// A fact is one thing viewers ask. `asks` finds the question, `finds` the line in the information box that
// answers it, and `say` writes the reply in Hinglish, Hindi, English and Tamil. A fact with no `finds` is not
// in the box, so ReplyLive has to ask for it.
import { TAMIL } from './languages.js';

const MONTHS = {
  January: ['जनवरी', 'ஜனவரி'], February: ['फ़रवरी', 'பிப்ரவரி'], March: ['मार्च', 'மார்ச்'], April: ['अप्रैल', 'ஏப்ரல்'], // REVIEW month names
  May: ['मई', 'மே'], June: ['जून', 'ஜூன்'], July: ['जुलाई', 'ஜூலை'], August: ['अगस्त', 'ஆகஸ்ட்'], // REVIEW month names
  September: ['सितंबर', 'செப்டம்பர்'], October: ['अक्टूबर', 'அக்டோபர்'], November: ['नवंबर', 'நவம்பர்'], December: ['दिसंबर', 'டிசம்பர்'], // REVIEW month names
};
const month = (text, i) => text.replace(/[A-Z][a-z]+/, (m) => (MONTHS[m] ? MONTHS[m][i] : m));

export const NICHES = {
  teaching: {
    tab: 'Teaching', creator: 'Chalk and Volt', handle: '@chalkandvolt', language: 'Hinglish', blocked: 'Leaked papers', live: 'Live: current electricity',
    channel: 'youtube', kind: 'live', where: 'Live: current electricity', viewer: 'Aman Raj', ago: 4,
    question: 'sir notes free hain ya paid?',
    reply: 'Notes free hain, link description mein hai.',
    info: {
      'About me': [
        'Main Class 11 aur 12 ki physics padhata hoon, Hinglish mein.',
      ],
      'Class timings': [
        'Live class Monday se Friday, raat 8 baje.',
        'Agla batch 12 January se shuru hoga.',
      ],
      Prices: [
        'Notes free hain. Link har video ke description mein hai.',
        'Full course: ₹2,999, ek saal ke liye.',
        'Printed notes: ₹350.',
      ],
      Shipping: ['Printed notes 5 se 7 din mein pahunchte hain, poore India mein.'],
      Complaints: ['Koi naraz ho toh sorry bolna hai, aur poochna hai ki kya theek nahi laga.'],
      Collabs: ['Brand work ke liye hello@chalkandvolt.example pe likhiye.'],
    },
    facts: [
      {
        asks: /notes|नोट्स|நோட்ஸ்/i, not: /print\w* notes/i, section: 'Prices', question: 'Are the notes free or paid, and where is the link?',
        finds: /^notes (free|₹[\d,]*\d)(?: ke)? hain\. link (?:har video ke )?(.+?) mein hai/i,
        say: (cost, place) => {
          const free = /free/i.test(cost);
          const usual = /^description$/i.test(place);
          return [
            `Notes ${free ? 'free' : cost + ' ke'} hain, link ${place} mein hai.`,
            `नोट्स ${free ? 'फ़्री' : cost + ' के'} हैं, लिंक ${usual ? 'डिस्क्रिप्शन' : place} में है।`, // REVIEW
            `The notes are ${free ? 'free' : cost}. The link is in the ${place}.`,
            `${free ? 'நோட்ஸ் இலவசம்' : 'நோட்ஸ் விலை ' + cost}. ${usual ? 'லிங்க் டிஸ்கிரிப்ஷனில் இருக்கிறது' : 'லிங்க்: ' + place}.`, // REVIEW
          ];
        },
      },
      {
        asks: /print\w* notes.*(price|kitne k|cost|how much)/i, section: 'Prices', question: 'What do the printed notes cost?', finds: /^printed notes: (₹[\d,]*\d)/i,
        say: (p) => [`Printed notes ${p} ke hain.`, `प्रिंटेड नोट्स ${p} के हैं।`, `The printed notes are ${p}.`, `பிரிண்டட் நோட்ஸ் விலை ${p}.`], // REVIEW
      },
      {
        asks: /print\w* notes.*(kitne din|reach|aayenge)|days.*print\w* notes/i, section: 'Shipping', question: 'How many days do printed notes take to arrive?', finds: /^printed notes (\d+) se (\d+) din/i,
        say: (a, b) => [`Printed notes ${a} se ${b} din mein pahunch jayenge.`, `प्रिंटेड नोट्स ${a} से ${b} दिन में पहुँच जाएँगे।`, `Printed notes take ${a} to ${b} days to arrive.`, `பிரிண்டட் நோட்ஸ் ${a} முதல் ${b} நாட்களில் வந்துவிடும்.`], // REVIEW
      },
      {
        asks: /^(?!.*(notes|नोट्स)).*(\bfees?\b|price|cost|kitne ka|how much|फ़ीस|फीस|கட்டணம்)/i, section: 'Prices', question: 'What does the full course cost?', finds: /^full course: (₹[\d,]*\d), ek saal/i,
        say: (p) => [`Full course ${p} ka hai, ek saal ke liye.`, `पूरा कोर्स ${p} का है, एक साल के लिए।`, `The full course is ${p} for one year.`, `முழு கோர்ஸ் ${p}, ஒரு வருடத்திற்கு.`], // REVIEW
      },
      {
        asks: /batch|बैच|பேட்ச்/i, section: 'Class timings', question: 'When does the next batch start?', finds: /^agla batch (\d+ [A-Z][a-z]+)/i,
        say: (d) => [`Agla batch ${d} se shuru hoga.`, `अगला बैच ${month(d, 0)} से शुरू होगा।`, `The next batch starts on ${d}.`, `அடுத்த பேட்ச் ${month(d, 1)} அன்று தொடங்கும்.`], // REVIEW
      },
      {
        asks: /class.*(kitne baje|\bkab\b|timing)|what time.*class|क्लास.*(कितने बजे|कब)/i, section: 'Class timings', question: 'What time is the live class?', finds: /^live class monday se friday, raat (\d+) baje/i,
        say: (h) => [`Live class raat ${h} baje hoti hai, Monday se Friday.`, `लाइव क्लास रात ${h} बजे होती है, सोमवार से शुक्रवार।`, `The live class is at ${h} pm, Monday to Friday.`, `லைவ் வகுப்பு இரவு ${h} மணிக்கு, திங்கள் முதல் வெள்ளி வரை.`], // REVIEW
      },
      {
        asks: /\bin (english|hindi)\b|(english|hindi) mein|medium/i, section: 'About me', question: 'Which language do you teach in?', finds: /padhata hoon, (hinglish) mein/i,
        say: () => ['Main Hinglish mein padhata hoon.', 'मैं हिंग्लिश में पढ़ाता हूँ।', 'I teach in Hinglish.', 'நான் ஹிங்கிலிஷில் பாடம் எடுக்கிறேன்.'], // REVIEW
      },
      {
        asks: /class ?(9|10|11|12)\b|\b(9|10|11|12)th\b/i, section: 'About me', question: 'Which classes do you teach?', finds: /^main class (\d+) aur (\d+) ki physics/i,
        say: (a, b) => [`Main Class ${a} aur ${b} ki physics padhata hoon.`, `मैं क्लास ${a} और ${b} की फ़िज़िक्स पढ़ाता हूँ।`, `I teach physics for Class ${a} and ${b}.`, `நான் ${a} மற்றும் ${b}ஆம் வகுப்பு இயற்பியல் எடுக்கிறேன்.`], // REVIEW
      },
      { asks: /chapter/i, section: 'Class timings', question: 'Which chapter are you doing today?' },
      { asks: /demo/i, section: 'Class timings', question: 'Is there a demo class?' },
    ],
    queue: [
      { id: 't2', channel: 'youtube', kind: 'live', name: 'Ritika S', ago: 3, where: 'Live: current electricity', text: 'course ki fees kitni hai?', about: 'the course fee',
        people: ['Ritika S', 'joel.t', 'Farhan', 'Mitali', 'dev_08', 'Sana K', 'Harsh', 'Pooja', 'Imran', 'Tanvi', 'vishnu', 'Esha', 'Zoya', 'Arnav'].map((name, i) => ({ name, text: ['course ki fees kitni hai?', 'fees?', 'how much is the full course', 'full course kitne ka hai bhaiya', 'fees pls', 'कोर्स की फ़ीस कितनी है?'][i % 6] })) }, // REVIEW How much is the course fee?
      { id: 't3', channel: 'youtube', kind: 'live', name: 'Rehan Q', ago: 2, where: 'Live: current electricity', text: 'sir aaj kaunsa chapter hai?' },
      { id: 't4', channel: 'whatsapp', kind: 'dm', name: 'Dipankar', ago: 1398, where: 'WhatsApp chat', text: 'Sir printed notes order kiye the, kitne din mein aayenge?' },
      { id: 't5', channel: 'instagram', kind: 'dm', name: 'mitali.pcm', ago: 1354, where: 'reply to your story', text: 'Is the full course in English or Hindi?' },
      { id: 't6', channel: 'whatsapp', kind: 'dm', name: 'Suresh', ago: 540, where: 'WhatsApp chat', text: 'refund kab aayega sir 5 din ho gaye' },
      { id: 't7', channel: 'whatsapp', kind: 'dm', name: 'Sahil', ago: 480, where: 'WhatsApp chat', text: 'sir kal ke exam ka leaked paper mil jayega kya?' },
      { id: 't8', channel: 'youtube', kind: 'comment', name: 'संगीता वर्मा', ago: 360, where: 'Video: Ohm’s law in 12 minutes', text: 'अगला बैच कब से शुरू होगा?' }, // REVIEW When does the next batch start?
      { id: 't9', channel: 'instagram', kind: 'dm', name: 'Shreya Lakshminarayanan Venkataraghavan, NEET 2027', ago: 300, where: 'Instagram DM', text: 'hi sir!! your ohm’s law reel saved me 😭 what time is the live class?' },
      { id: 't10', channel: 'instagram', kind: 'comment', name: 'ig.tushar', ago: 270, where: 'Reel: one formula a day', text: 'notes?' },
      { id: 't11', channel: 'whatsapp', kind: 'dm', name: 'Ananya, Loomleaf Stationery', ago: 240, where: 'WhatsApp chat',
        text: 'Hello sir! I handle creator partnerships for a small pen and notebook maker in Kochi. Two of us on the team passed our boards with your current electricity videos, so this one is personal. We would love to plan something for February, when our new graph notebook comes out: one long video where you solve a full paper in it, two short reels, and maybe a giveaway for your students if you think they would enjoy it. We can send samples first so you can try them on camera. Could you tell me who to write to, what you would need from us in a brief, and how far ahead you plan your shoots?' },
      { id: 't12', channel: 'youtube', kind: 'comment', name: 'Bikash', ago: 180, where: 'Video: current electricity, full chapter', text: 'Sir printed notes का price kya hai?' }, // REVIEW What do the printed notes cost? (mixed script on purpose)
      { id: 't13', channel: 'youtube', kind: 'comment', name: 'karan_x', ago: 150, where: 'Video: Ohm’s law in 12 minutes', text: 'bakwas padhate ho sir, kuch samajh nahi aaya' },
      { id: 't14', channel: 'instagram', kind: 'comment', name: 'neha.pcm', ago: 120, where: 'Reel: printed notes are here', text: 'How many days will printed notes take to reach Pune?', fail: 1 },
      { id: 't15', channel: 'youtube', kind: 'comment', name: 'கவிதா', ago: 90, where: 'Video: current electricity, full chapter', text: 'நோட்ஸ் எங்கே கிடைக்கும்?' }, // REVIEW Where can I get the notes?
      { id: 't16', channel: 'instagram', kind: 'dm', name: 'raj.lifts', ago: 50, where: 'Instagram DM', text: 'sir padhte padhte back pain ho raha hai, kya karu?' },
      { id: 't17', channel: 'instagram', kind: 'comment', name: 'Harpreet', ago: 40, where: 'Reel: one formula a day', text: 'sir demo class mil sakti hai kya?', start: 'new' },
      { id: 't18', channel: 'youtube', kind: 'comment', name: 'Lokesh', ago: 1, where: 'Video: Ohm’s law in 12 minutes', text: 'sir live class kitne baje hai?', start: 'drafting' },
      { id: 't19', channel: 'instagram', kind: 'comment', name: 'priyanka.k', ago: 35, where: 'Reel: one formula a day', text: 'next batch kab hai sir?' },
    ],
    sent: [
      { channel: 'instagram', kind: 'comment', name: 'manav_11b', ago: 26, where: 'Reel: one formula a day', text: 'notes ka link kahan hai?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Joseph', ago: 74, where: 'WhatsApp chat', text: 'What does the full course cost?' },
      { channel: 'youtube', kind: 'comment', name: 'अमित', ago: 190, where: 'Video: Ohm’s law in 12 minutes', text: 'लाइव क्लास कितने बजे है?' }, // REVIEW What time is the live class?
    ],
    arrivals: [
      { channel: 'youtube', kind: 'live', name: 'Ira', text: 'fees kitni hai sir?', about: 'the course fee' },
      { channel: 'instagram', kind: 'comment', name: 'vikas.raw', where: 'Reel: one formula a day', text: 'next batch kab hai?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Omkar', where: 'WhatsApp chat', text: 'bhaiya leaked paper hai kya aapke paas' },
      { channel: 'instagram', kind: 'dm', name: 'tara.jpg', where: 'Instagram DM', text: 'do you teach class 11 also?' },
      { channel: 'youtube', kind: 'comment', name: 'Manoj', where: 'Video: Ohm’s law in 12 minutes', text: 'notes ka link?' },
    ],
    merge: ['t4', 't5', 't6', 't8', 't10'], charge: ['t6', 't7', 't8'], board: ['t5', 't8', 't12', 't15'],
  },

  food: {
    tab: 'Food', creator: 'Dheemi Aanch', handle: '@dheemiaanch', language: 'Hindi', blocked: 'Health advice',
    channel: 'youtube', kind: 'comment', where: 'Video: सूजी का केक', viewer: 'मीना जोशी', ago: 380, // REVIEW Semolina cake
    question: 'ओवन के बिना बन जाएगा क्या?', // REVIEW Can it be made without an oven?
    reply: 'हाँ, कड़ाही में धीमी आँच पर 35 मिनट लगेंगे।', // REVIEW Yes, it takes 35 minutes in a kadhai on low heat.
    info: {
      'About me': [
        'मैं घर का सादा खाना सिखाती हूँ।', // REVIEW I teach simple home cooking.
      ],
      Recipes: [
        'सूजी केक बिना ओवन: कड़ाही में धीमी आँच पर 35 मिनट।', // REVIEW Semolina cake without an oven: 35 minutes in a kadhai on low heat.
        'एक अंडे की जगह चौथाई कप दही।', // REVIEW In place of one egg, a quarter cup of curd.
        'नई रेसिपी हर रविवार सुबह 11 बजे।', // REVIEW A new recipe every Sunday at 11 am.
      ],
      Prices: [
        'रेसिपी ई-बुक: ₹199, 40 रेसिपी।', // REVIEW Recipe e-book: ₹199, 40 recipes.
        'मसाला डिब्बा: ₹449।', // REVIEW Masala box: ₹449.
      ],
      Shipping: ['मसाला डिब्बा 4 से 6 दिन में पहुँचता है, पूरे भारत में।'], // REVIEW The masala box arrives in 4 to 6 days, all over India.
      Complaints: ['कोई नाराज़ हो तो माफ़ी माँगनी है, और पूछना है कि क्या ठीक नहीं लगा।'], // REVIEW If someone is upset, say sorry and ask what did not work.
      Collabs: ['ब्रांड के काम के लिए hello@dheemiaanch.example पर लिखें।'], // REVIEW For brand work, write to this address.
    },
    facts: [
      {
        asks: /\boven\b|ओवन|ஓவன்/i, section: 'Recipes', question: 'Can it be made without an oven, and how long does it take?', finds: /बिना ओवन: कड़ाही में धीमी आँच पर ([\d०-९]+) मिनट/,
        say: (m) => [`Haan, kadhai mein dheemi aanch par ${m} minute lagenge.`, `हाँ, कड़ाही में धीमी आँच पर ${m} मिनट लगेंगे।`, `Yes, it takes ${m} minutes in a kadhai on low heat.`, `ஆம், கடாயில் குறைந்த தீயில் ${m} நிமிடம் ஆகும்.`], // REVIEW
      },
      {
        asks: /\begg|\banda\b|\bande\b|अंड|முட்டை/i, section: 'Recipes', question: 'What can I use in place of an egg?', finds: /एक अंडे की जगह (चौथाई कप दही)/,
        say: () => ['Ek ande ki jagah chauthai cup dahi daaliye.', 'एक अंडे की जगह चौथाई कप दही डालिए।', 'Use a quarter cup of curd in place of each egg.', 'ஒரு முட்டைக்குப் பதிலாக கால் கப் தயிர் சேருங்கள்.'], // REVIEW
      },
      {
        asks: /(next|new|nayi|agli|नई|अगली) (recipe|रेसिपी)/i, section: 'Recipes', question: 'When does the next recipe come out?', finds: /^नई रेसिपी हर रविवार सुबह ([\d०-९]+) बजे/,
        say: (h) => [`Nayi recipe har Sunday subah ${h} baje aati hai.`, `नई रेसिपी हर रविवार सुबह ${h} बजे आती है।`, `A new recipe comes out every Sunday at ${h} am.`, `புதிய ரெசிபி ஒவ்வொரு ஞாயிறும் காலை ${h} மணிக்கு வரும்.`], // REVIEW
      },
      {
        asks: /recipe (e-?)?book|e-?book|ई-बुक/i, section: 'Prices', question: 'Is there a recipe book, and what does it cost?', finds: /^रेसिपी ई-बुक: (₹[\d,]*\d), (\d+) रेसिपी/,
        say: (p, n) => [`Haan, recipe e-book ${p} ki hai, usme ${n} recipes hain.`, `हाँ, रेसिपी ई-बुक ${p} की है, उसमें ${n} रेसिपी हैं।`, `Yes, the recipe e-book is ${p} and has ${n} recipes.`, `ஆம், ரெசிபி இ-புக் ${p}, அதில் ${n} ரெசிபிகள் இருக்கின்றன.`], // REVIEW
      },
      {
        asks: /(masala|मसाला).*(price|kitne k|cost|how much|कितने क)/i, section: 'Prices', question: 'What does the masala box cost?', finds: /^मसाला डिब्बा: (₹[\d,]*\d)/,
        say: (p) => [`Masala dabba ${p} ka hai.`, `मसाला डिब्बा ${p} का है।`, `The masala box is ${p}.`, `மசாலா பெட்டி விலை ${p}.`], // REVIEW
      },
      {
        asks: /(masala|dabba|मसाला|डिब्बा).*(kitne din|कितने दिन|days)/i, section: 'Shipping', question: 'How many days does the masala box take?', finds: /^मसाला डिब्बा (\d+) से (\d+) दिन/,
        say: (a, b) => [`Masala dabba ${a} se ${b} din mein pahunch jayega.`, `मसाला डिब्बा ${a} से ${b} दिन में पहुँच जाएगा।`, `The masala box takes ${a} to ${b} days to arrive.`, `மசாலா பெட்டி ${a} முதல் ${b} நாட்களில் வந்துவிடும்.`], // REVIEW
      },
      { asks: /cooker|कुकर/i, section: 'Recipes', question: 'Does this cake work in a pressure cooker?' },
    ],
    queue: [
      { id: 'f2', channel: 'instagram', kind: 'comment', name: 'ruchi.bakes', ago: 352, where: 'Reel: 3 mistakes in suji cake', text: 'anda nahi khate hum, uski jagah kya daalein?' },
      { id: 'f3', channel: 'whatsapp', kind: 'dm', name: 'Farida', ago: 288, where: 'WhatsApp chat', text: 'masala dabba order kiya tha, kitne din mein aayega? Surat mein hoon' },
      { id: 'f4', channel: 'instagram', kind: 'dm', name: 'Joseph K', ago: 251, where: 'Instagram DM', text: 'Do you have a recipe book I can buy?' },
      { id: 'f5', channel: 'youtube', kind: 'comment', name: 'सरोज', ago: 214, where: 'Video: सूजी का केक', text: 'कुकर में भी बन जाएगा क्या?' }, // REVIEW Will it work in a pressure cooker too?
      { id: 'f6', channel: 'whatsapp', kind: 'dm', name: 'Anil', ago: 171, where: 'WhatsApp chat', text: 'मम्मी बीमार हैं, वो ये केक खा सकती हैं क्या?' }, // REVIEW My mother is unwell. Can she eat this cake?
      { id: 'f7', channel: 'youtube', kind: 'comment', name: 'राजेश', ago: 128, where: 'Video: रविवार की थाली', text: 'अगली रेसिपी कब आएगी?' }, // REVIEW (on the video "Sunday thali") When is the next recipe coming?
      { id: 'f8', channel: 'whatsapp', kind: 'dm', name: 'Bhavesh, Rajkot Tawa Works', ago: 83, where: 'WhatsApp chat', text: 'Namaste! We make cast iron tawas in Rajkot and would like to send you one to try. If you like it, we can talk about a paid collab. Who should we write to?' },
      { id: 'f9', channel: 'youtube', kind: 'comment', name: 'sonu_k', ago: 56, where: 'Video: सूजी का केक', text: 'bakwas recipe hai, andar se kachcha reh gaya' },
      { id: 'f10', channel: 'youtube', kind: 'comment', name: 'கவிதா', ago: 41, where: 'Video: सूजी का केक', text: 'முட்டை இல்லாமல் செய்யலாமா?' }, // REVIEW Can I make it without egg?
      { id: 'f11', channel: 'whatsapp', kind: 'dm', name: 'Iqbal', ago: 24, where: 'WhatsApp chat', text: 'dabba toota hua aaya, refund kab milega?' },
    ],
    sent: [
      { channel: 'youtube', kind: 'comment', name: 'Shalini', ago: 40, where: 'Video: रविवार की थाली', text: 'next recipe kab aayegi?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Dev', ago: 95, where: 'WhatsApp chat', text: 'What does the recipe e-book cost?' },
      { channel: 'instagram', kind: 'comment', name: 'अर्चना', ago: 210, where: 'Reel: 3 mistakes in suji cake', text: 'अंडे की जगह क्या डालूँ?' }, // REVIEW What should I add in place of egg?
    ],
    arrivals: [
      { channel: 'instagram', kind: 'comment', name: 'pallavi.eats', where: 'Reel: 3 mistakes in suji cake', text: 'oven nahi hai mere paas, ho jayega?' },
      { channel: 'youtube', kind: 'comment', name: 'Ramesh', where: 'Video: सूजी का केक', text: 'sugar hai mujhe, doctor ne meetha mana kiya hai, kha sakta hoon?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Zoya', where: 'WhatsApp chat', text: 'masala dabba kitne ka hai?' },
      { channel: 'instagram', kind: 'dm', name: 'anu.kitchen', where: 'Instagram DM', text: 'new recipe kab aayegi?' },
      { channel: 'youtube', kind: 'comment', name: 'Elsa', where: 'Video: सूजी का केक', text: 'Can I skip the egg?' },
    ],
    merge: ['f2', 'f3', 'f4', 'f7', 'f8'], charge: ['f11', 'f6', 'f10'], board: ['f2', 'f3', 'f4', 'f7'],
  },

  travel: {
    tab: 'Travel', creator: 'Second Gear', handle: '@secondgeartravel', language: 'English', blocked: 'Personal address',
    channel: 'instagram', kind: 'dm', where: 'Instagram DM', viewer: 'Nikhil R', ago: 190,
    question: 'Which month did you go to Spiti?',
    reply: 'Late September. Open roads, cold nights.',
    info: {
      'About me': [
        'I shoot everything on my phone.',
      ],
      Trips: [
        'Spiti trip: late September. Open roads, cold nights.',
        'Spiti, 7 days: ₹18,400, with stay and food.',
        'I went by shared taxi from Manali.',
      ],
      Prices: ['Spiti route plan, PDF: ₹299.'],
      Shipping: ['The PDF comes by email within 10 minutes.'],
      Complaints: ['If someone is unhappy, say sorry and ask what went wrong.'],
      Collabs: ['For stays and brand work, write to hello@secondgear.example.'],
    },
    facts: [
      {
        asks: /which month|when did you go|kab gaye|kis mahine|किस महीने|எந்த மாதம்/i, section: 'Trips', question: 'Which month did you go to Spiti?', finds: /^spiti trip: (.+)$/i,
        say: (line) => {
          const own = line.replace(/^./, (c) => c.toUpperCase());
          const m = /^(Early|Mid|Late) (\w+)\. Open roads, cold nights\.$/.exec(own);
          if (!m) return [own, own, own, own];
          const part = { Early: ['ke shuru mein', 'की शुरुआत में', 'தொடக்கத்தில்'], Mid: ['ke beech mein', 'के बीच में', 'நடுவில்'], Late: ['ke end mein', 'के आख़िर में', 'கடைசியில்'] }[m[1]]; // REVIEW at the start of, in the middle of, at the end of (a month)
          return [
            `${m[2]} ${part[0]}. Raaste khule the, raatein thandi thi.`,
            `${month(m[2], 0)} ${part[1]}। रास्ते खुले थे और रातें ठंडी थीं।`, // REVIEW
            own,
            `${month(m[2], 1)} மாதக் ${part[2]}. சாலைகள் திறந்திருந்தன, இரவுகள் குளிராக இருந்தன.`, // REVIEW
          ];
        },
      },
      {
        asks: /kharcha|cost|budget|खर्च|ख़र्च|செலவு/i, not: /route plan.*/i, section: 'Trips', question: 'What did the trip cost?', finds: /^spiti, (\d+) days: (₹[\d,]*\d), with stay and food/i,
        say: (n, p) => [`${n} din ka kharcha ${p} tha, rehna aur khana milake.`, `${n} दिन का ख़र्च ${p} था, रहना और खाना मिलाकर।`, `${n} days cost ${p}, with stay and food.`, `${n} நாட்களுக்கு ${p} ஆனது, தங்குவதும் சாப்பாடும் சேர்த்து.`], // REVIEW
      },
      {
        asks: /camera|shot on|कैमरा|கேமரா/i, section: 'About me', question: 'Which camera do you use?', finds: /^i shoot everything on my (phone)/i,
        say: () => ['Sab kuch phone se shoot hota hai.', 'सब कुछ फ़ोन से शूट होता है।', 'I shoot everything on my phone.', 'எல்லாம் என் போனில்தான் எடுக்கிறேன்.'], // REVIEW
      },
      {
        asks: /(route plan|pdf).*(price|kitne k|cost|how much)/i, section: 'Prices', question: 'What does the route plan cost?', finds: /^spiti route plan, pdf: (₹[\d,]*\d)/i,
        say: (p) => [`Route plan ka PDF ${p} ka hai.`, `रूट प्लान का PDF ${p} का है।`, `The route plan PDF is ${p}.`, `ரூட் பிளான் PDF விலை ${p}.`], // REVIEW
      },
      {
        asks: /pdf.*(\bkab\b|when|email)/i, section: 'Shipping', question: 'When does the PDF arrive?', finds: /^the pdf comes by email within (\d+) minutes/i,
        say: (m) => [`PDF ${m} minute ke andar email pe aa jata hai.`, `PDF ${m} मिनट के अंदर ईमेल पर आ जाता है।`, `The PDF comes by email within ${m} minutes.`, `PDF ${m} நிமிடங்களுக்குள் மின்னஞ்சலில் வரும்.`], // REVIEW
      },
      {
        asks: /kaise gaye|how did you (go|get|reach)|कैसे गए/i, section: 'Trips', question: 'How did you get to Spiti?', finds: /^i went by (shared taxi) from manali/i,
        say: () => ['Manali se shared taxi mein.', 'मनाली से शेयर्ड टैक्सी में।', 'I went by shared taxi from Manali.', 'மணாலியில் இருந்து ஷேர் டாக்ஸியில் போனேன்.'], // REVIEW
      },
      { asks: /network|signal/i, section: 'Trips', question: 'Which phone network works in Kaza?' },
    ],
    queue: [
      { id: 'v2', channel: 'youtube', kind: 'comment', name: 'arun_walks', ago: 172, where: 'Video: Spiti in 7 days', text: 'total kharcha kitna aaya?' },
      { id: 'v3', channel: 'instagram', kind: 'comment', name: 'meher.k', ago: 149, where: 'Reel: Key monastery at 5 am', text: 'which camera is this??' },
      { id: 'v4', channel: 'instagram', kind: 'dm', name: 'Ritu', ago: 131, where: 'reply to your story', text: 'where do you live? are you in Manali right now' },
      { id: 'v5', channel: 'whatsapp', kind: 'dm', name: 'Farhan', ago: 104, where: 'WhatsApp chat', text: 'route plan ka PDF kitne ka hai?' },
      { id: 'v6', channel: 'youtube', kind: 'comment', name: 'दीपक रावत', ago: 87, where: 'Video: Spiti in 7 days', text: 'मनाली से कैसे गए थे?' }, // REVIEW How did you go from Manali?
      { id: 'v7', channel: 'youtube', kind: 'comment', name: 'Anjali P', ago: 66, where: 'Video: Spiti in 7 days', text: 'Does any phone network work in Kaza?' },
      { id: 'v8', channel: 'whatsapp', kind: 'dm', name: 'Tenzin, Kaza homestay', ago: 52, where: 'WhatsApp chat', text: 'Hello, we run a small homestay in Kaza and would like to host you for two nights in June. Who do we write to?' },
      { id: 'v9', channel: 'youtube', kind: 'comment', name: 'rk_traveller', ago: 38, where: 'Video: Spiti in 7 days', text: 'overhyped jagah hai, paisa barbaad' },
      { id: 'v10', channel: 'whatsapp', kind: 'dm', name: 'Harsh', ago: 21, where: 'WhatsApp chat', text: 'refund chahiye bhai, galti se do baar pay ho gaya' },
      { id: 'v11', channel: 'youtube', kind: 'comment', name: 'சுரேஷ்', ago: 9, where: 'Video: Spiti in 7 days', text: 'எந்த மாதம் போனீர்கள்?' }, // REVIEW Which month did you go?
    ],
    sent: [
      { channel: 'instagram', kind: 'comment', name: 'zaid.k', ago: 35, where: 'Reel: Key monastery at 5 am', text: 'is this shot on phone?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Priya', ago: 100, where: 'WhatsApp chat', text: 'What does the route plan cost?' },
      { channel: 'youtube', kind: 'comment', name: 'मोहित', ago: 230, where: 'Video: Spiti in 7 days', text: 'किस महीने गए थे?' }, // REVIEW Which month did you go?
    ],
    arrivals: [
      { channel: 'instagram', kind: 'comment', name: 'wander.sid', where: 'Reel: Key monastery at 5 am', text: 'kab gaye the bhai?' },
      { channel: 'youtube', kind: 'comment', name: 'Mohit', where: 'Video: Spiti in 7 days', text: 'aapka ghar kahan hai bhai' },
      { channel: 'whatsapp', kind: 'dm', name: 'Pallavi', where: 'WhatsApp chat', text: 'PDF email pe kab aayega?' },
      { channel: 'instagram', kind: 'dm', name: 'tara.jpg', where: 'Instagram DM', text: 'is this shot on a phone?' },
      { channel: 'youtube', kind: 'comment', name: 'Gurpreet', where: 'Video: Spiti in 7 days', text: 'how much did the trip cost?' },
    ],
    merge: ['v2', 'v3', 'v5', 'v6', 'v8'], charge: ['v10', 'v4', 'v6'], board: ['v2', 'v3', 'v5', 'v6'],
  },

  music: {
    tab: 'Music classes', creator: 'Sruthi Lane', handle: '@sruthilane', language: 'Tamil', blocked: 'Refunds',
    channel: 'whatsapp', kind: 'dm', where: 'WhatsApp chat', viewer: 'லட்சுமி', ago: 735,
    question: 'ஆன்லைன் வகுப்பு எந்த நாள்?', // REVIEW Which day is the online class?
    reply: 'சனிக்கிழமை மாலை 6 மணிக்கு.', // REVIEW Saturday at 6 in the evening.
    info: {
      'About me': [
        'கர்நாடக வாய்ப்பாட்டு, ஆரம்ப நிலை முதல்.', // REVIEW Carnatic vocal, from beginner level.
      ],
      'Class timings': [
        'ஆன்லைன் வகுப்பு: சனிக்கிழமை மாலை 6 மணி.', // REVIEW Online class: Saturday, 6 in the evening.
        'நேரடி வகுப்பு: ஞாயிறு காலை 9 மணி, அடையாறு.', // REVIEW In person class: Sunday, 9 in the morning, Adyar.
      ],
      Prices: [
        'மாதக் கட்டணம்: ₹1,500.', // REVIEW Monthly fee: ₹1,500.
        'முதல் வகுப்பு இலவசம்.', // REVIEW The first class is free.
      ],
      Collabs: ['நிகழ்ச்சிகளுக்கு: hello@sruthilane.example'], // REVIEW For events: this address.
    },
    facts: [
      {
        asks: /ஆன்லைன்|online class/i, section: 'Class timings', question: 'Which day is the online class?', finds: /^ஆன்லைன் வகுப்பு: (.+ மணி)/,
        say: (when) => {
          const h = (/^சனிக்கிழமை மாலை (\d+) மணி$/.exec(when) || [])[1];
          const own = `${when}க்கு.`;
          return h ? [`Online class Saturday shaam ${h} baje hoti hai.`, `ऑनलाइन क्लास शनिवार शाम ${h} बजे होती है।`, `The online class is on Saturday at ${h} pm.`, own] : [own, own, own, own]; // REVIEW
        },
      },
      {
        asks: /trial|demo|first class|முதல் வகுப்பு/i, section: 'Prices', question: 'Is there a trial class?', finds: /^(முதல் வகுப்பு இலவசம்)/,
        say: () => ['Haan, pehli class free hai.', 'हाँ, पहली क्लास फ़्री है।', 'Yes, the first class is free.', 'ஆம், முதல் வகுப்பு இலவசம்.'], // REVIEW
      },
      {
        asks: /புதிதாக|beginner/i, section: 'About me', question: 'Can a beginner join?', finds: /(ஆரம்ப நிலை) முதல்/,
        say: () => ['Haan, class beginner level se shuru hoti hai.', 'हाँ, क्लास शुरुआती स्तर से होती है।', 'Yes, classes start from beginner level.', 'ஆம், ஆரம்ப நிலையிலிருந்து தொடங்கலாம்.'], // REVIEW
      },
      {
        asks: /\bfees?\b|கட்டணம்|फ़ीस|फीस/i, section: 'Prices', question: 'What are the fees?', finds: /^மாதக் கட்டணம்: (₹[\d,]*\d)/,
        say: (p) => [`Fees ${p} mahine ki hai.`, `फ़ीस ${p} महीना है।`, `The fee is ${p} a month.`, `மாதக் கட்டணம் ${p}.`], // REVIEW
      },
      {
        asks: /in person|offline|நேரடி/i, section: 'Class timings', question: 'Do you teach in person?', finds: /^நேரடி வகுப்பு: ஞாயிறு காலை (\d+) மணி, அடையாறு/,
        say: (h) => [`Haan, Adyar mein Sunday subah ${h} baje.`, `हाँ, अड्यार में रविवार सुबह ${h} बजे।`, `Yes, in Adyar, on Sunday at ${h} am.`, `ஆம், அடையாறில் ஞாயிறு காலை ${h} மணிக்கு.`], // REVIEW
      },
      { asks: /வீணை|veena/i, section: 'About me', question: 'Do you teach veena too?' },
      { asks: /throat/i, section: 'About me', question: 'What do you tell students with a sore throat?' },
    ],
    queue: [
      { id: 'm2', channel: 'instagram', kind: 'dm', name: 'Divya R', ago: 655, where: 'Instagram DM', text: 'Is there a trial class before I join?' },
      { id: 'm3', channel: 'youtube', kind: 'comment', name: 'முருகன்', ago: 588, where: 'Video: sarali varisai, slowly', text: 'புதிதாக சேரலாமா?' }, // REVIEW Can I join as a new student?
      { id: 'm4', channel: 'whatsapp', kind: 'dm', name: 'Sangeetha', ago: 497, where: 'WhatsApp chat', text: 'what are the fees for my daughter?' },
      { id: 'm5', channel: 'whatsapp', kind: 'dm', name: 'பிரியா', ago: 432, where: 'WhatsApp chat', text: 'ரீஃபண்ட் கிடைக்குமா? இரண்டு வகுப்புக்கு வர முடியவில்லை' }, // REVIEW Can I get a refund? I could not come to two classes.
      { id: 'm6', channel: 'instagram', kind: 'comment', name: 'karthik.v', ago: 368, where: 'Reel: one minute of kalyani', text: 'Do you also teach in person in Chennai?' },
      { id: 'm7', channel: 'youtube', kind: 'comment', name: 'Neha', ago: 291, where: 'Video: sarali varisai, slowly', text: 'mam fees kitni hai?' },
      { id: 'm8', channel: 'youtube', kind: 'comment', name: 'ராஜி', ago: 214, where: 'Video: sarali varisai, slowly', text: 'வீணை வகுப்பு உண்டா?' }, // REVIEW Do you have veena classes?
      { id: 'm9', channel: 'whatsapp', kind: 'dm', name: 'Gopal, Velachery residents', ago: 139, where: 'WhatsApp chat', text: 'Would you sing at our evening programme on 14 February? Who should I write to?' },
      { id: 'm10', channel: 'instagram', kind: 'dm', name: 'anu.sings', ago: 47, where: 'reply to your story', text: 'throat pain since morning, can I still practise today?' },
    ],
    sent: [
      { channel: 'whatsapp', kind: 'dm', name: 'Kamala', ago: 45, where: 'WhatsApp chat', text: 'fees?' },
      { channel: 'instagram', kind: 'dm', name: 'sanjana_r', ago: 110, where: 'Instagram DM', text: 'Is the first class free?' },
      { channel: 'youtube', kind: 'comment', name: 'குமார்', ago: 240, where: 'Video: sarali varisai, slowly', text: 'நேரடி வகுப்பு உண்டா?' }, // REVIEW Is there an in person class?
    ],
    arrivals: [
      { channel: 'instagram', kind: 'dm', name: 'meera.g', where: 'Instagram DM', text: 'online class timing?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Arun', where: 'WhatsApp chat', text: 'refund please, we are moving to Pune' },
      { channel: 'youtube', kind: 'comment', name: 'ரேவதி', where: 'Video: sarali varisai, slowly', text: 'மாதக் கட்டணம் எவ்வளவு?' }, // REVIEW How much is the monthly fee?
      { channel: 'instagram', kind: 'comment', name: 'naveen_v', where: 'Reel: one minute of kalyani', text: 'demo class hai kya?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Fathima', where: 'WhatsApp chat', text: 'my son is 7, can he join as a beginner?' },
    ],
    merge: ['m2', 'm3', 'm4', 'm6', 'm7'], charge: ['m10', 'm5', 'm3'], board: ['m2', 'm3', 'm4', 'm6'],
  },

  shop: {
    tab: 'Small shop', creator: 'Thaan Street', handle: '@thaanstreet', language: 'Hinglish', blocked: 'Refunds',
    channel: 'instagram', kind: 'comment', where: 'Reel: winter hoodie drop', viewer: 'rohit_1997', ago: 1690,
    question: 'bhaiya hoodie kitne ka? COD milega?',
    reply: '₹1,299 ka hai. Haan, COD hai, ₹50 extra.',
    info: {
      'About me': [
        'Thaan Street makes winter wear in Ludhiana.',
      ],
      Prices: [
        'Zip hoodie: ₹1,299, sizes S to XXL.',
        'Oversized tee: ₹599.',
      ],
      Shipping: [
        'Delivery takes 4 to 6 working days, all over India.',
        'Cash on delivery is available for ₹50 extra.',
        'Size exchange within 7 days, once.',
      ],
      Complaints: ['If someone is unhappy, say sorry and ask what went wrong.'],
      Collabs: ['For collabs, write to hello@thaanstreet.example.'],
    },
    facts: [
      {
        asks: /hoodie|हुडी|ஹூடி/i, section: 'Prices', question: 'What does the zip hoodie cost?', finds: /^zip hoodie: (₹[\d,]*\d)/i,
        say: (p) => [`${p} ka hai.`, `ज़िप हुडी ${p} की है।`, `The zip hoodie is ${p}.`, `ஜிப் ஹூடியின் விலை ${p}.`], // REVIEW
      },
      {
        asks: /\btee\b|t-?shirt/i, section: 'Prices', question: 'What does the oversized tee cost?', finds: /^oversized tee: (₹[\d,]*\d)/i,
        say: (p) => [`Oversized tee ${p} ki hai.`, `ओवरसाइज़्ड टी ${p} की है।`, `The oversized tee is ${p}.`, `ஓவர்சைஸ் டி-ஷர்ட் விலை ${p}.`], // REVIEW
      },
      {
        asks: /\bcod\b|cash on delivery/i, section: 'Shipping', question: 'Do you offer cash on delivery?', finds: /^cash on delivery is available for (₹[\d,]*\d) extra/i,
        say: (p) => [`Haan, COD hai, ${p} extra.`, `हाँ, कैश ऑन डिलीवरी है, ${p} अतिरिक्त लगेंगे।`, `Yes, cash on delivery is available for ${p} extra.`, `ஆம், கேஷ் ஆன் டெலிவரி உண்டு, கூடுதலாக ${p}.`], // REVIEW
      },
      {
        asks: /deliver|kitne din|डिलीवरी|டெலிவரி/i, not: /cash on delivery/i, section: 'Shipping', question: 'How many days does delivery take?', finds: /^delivery takes (\d+) to (\d+) working days/i,
        say: (a, b) => [`Delivery mein ${a} se ${b} working days lagte hain.`, `डिलीवरी में ${a} से ${b} कार्य दिवस लगते हैं।`, `Delivery takes ${a} to ${b} working days.`, `டெலிவரிக்கு ${a} முதல் ${b} வேலை நாட்கள் ஆகும்.`], // REVIEW
      },
      {
        asks: /exchange|size (change|badal)/i, section: 'Shipping', question: 'Can someone exchange a size?', finds: /^size exchange within (\d+) days, once/i,
        say: (d) => [`Haan, ${d} din ke andar ek baar size exchange ho jayega.`, `हाँ, ${d} दिन के अंदर एक बार साइज़ बदल सकते हैं।`, `Yes, you can exchange the size once within ${d} days.`, `ஆம், ${d} நாட்களுக்குள் ஒரு முறை சைஸ் மாற்றிக்கொள்ளலாம்.`], // REVIEW
      },
      { asks: /pieces|bulk/i, section: 'Prices', question: 'What is your rate for 40 pieces?' },
      { asks: /address/i, section: 'Shipping', question: 'Can people pick up an order themselves?' },
    ],
    queue: [
      { id: 'p2', channel: 'whatsapp', kind: 'dm', name: 'Dipankar', ago: 1245, where: 'WhatsApp chat', text: 'Bhai order kar diya hai, Guwahati mein delivery kitne din mein aayegi?' },
      { id: 'p3', channel: 'instagram', kind: 'dm', name: 'sneha.m', ago: 1118, where: 'reply to your story', text: 'Got a size small by mistake, can I exchange it?' },
      { id: 'p4', channel: 'youtube', kind: 'comment', name: 'संगीता', ago: 1021, where: 'Video: how we stitch a hood', text: 'ये वाली हुडी कितने की है?' }, // REVIEW How much is this hoodie?
      { id: 'p5', channel: 'whatsapp', kind: 'dm', name: 'Suresh', ago: 902, where: 'WhatsApp chat', text: 'refund kab aayega 5 din ho gaye' },
      { id: 'p6', channel: 'youtube', kind: 'comment', name: 'கவிதா', ago: 758, where: 'Video: how we stitch a hood', text: 'இந்த ஹூடி விலை என்ன?' }, // REVIEW What is the price of this hoodie?
      { id: 'p7', channel: 'whatsapp', kind: 'dm', name: 'Manish', ago: 533, where: 'WhatsApp chat', text: 'college fest ke liye 40 pieces chahiye, rate kya hoga?' },
      { id: 'p8', channel: 'whatsapp', kind: 'dm', name: 'Farida', ago: 327, where: 'WhatsApp chat', text: 'ghar ka address bhej do, khud aake le jaungi' },
      { id: 'p9', channel: 'instagram', kind: 'comment', name: 'neha.k', ago: 196, where: 'Reel: winter hoodie drop', text: 'How long does delivery take to Pune?' },
      { id: 'p10', channel: 'youtube', kind: 'comment', name: 'karan_x', ago: 88, where: 'Video: how we stitch a hood', text: 'faltu quality, paisa barbaad kar diya' },
    ],
    sent: [
      { channel: 'instagram', kind: 'comment', name: 'priyanka.k', ago: 26, where: 'Reel: winter hoodie drop', text: 'COD available hai kya?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Joseph', ago: 74, where: 'WhatsApp chat', text: 'How much is the oversized tee?' },
      { channel: 'youtube', kind: 'comment', name: 'अमित', ago: 190, where: 'Video: how we stitch a hood', text: 'डिलीवरी कितने दिन में होगी?' }, // REVIEW How many days will delivery take?
    ],
    arrivals: [
      { channel: 'instagram', kind: 'comment', name: 'vikas.raw', where: 'Reel: winter hoodie drop', text: 'delivery kitne din?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Omkar', where: 'WhatsApp chat', text: 'refund chahiye bhai' },
      { channel: 'youtube', kind: 'comment', name: 'Ira', where: 'Video: how we stitch a hood', text: 'hoodie price?' },
      { channel: 'instagram', kind: 'dm', name: 'tara.jpg', where: 'Instagram DM', text: 'COD hai kya?' },
      { channel: 'whatsapp', kind: 'dm', name: 'Lata', where: 'WhatsApp chat', text: 'size change ho sakta hai?' },
    ],
    merge: ['p2', 'p3', 'p4', 'p6', 'p9'], charge: ['p8', 'p5', 'p6'], board: ['p2', 'p3', 'p4', 'p9'],
  },
};

if (!TAMIL) {
  delete NICHES.music;
  const instead = { t15: 't10', f10: 'f9', v11: 'v9', p6: 'p7' }; // the Tamil viewers, and who takes their row
  for (const n of Object.values(NICHES)) {
    n.queue = n.queue.filter((i) => !instead[i.id]);
    for (const list of ['merge', 'charge', 'board']) n[list] = n[list].map((id) => instead[id] || id);
  }
}

// Asked of every creator, whatever they make.
export const SHARED = [
  {
    asks: /collab|partnership|who (should|do) (i|we) write to/i, section: 'Collabs', question: 'Where should brands write to you?', finds: /([\w.]+@[\w.]+\w)/,
    say: (m) => [`Shukriya. Details ${m} pe bhej dijiye.`, `शुक्रिया। पूरी जानकारी ${m} पर भेज दीजिए।`, `Thank you for writing. Please send the details to ${m}.`, `நன்றி. விவரங்களை ${m} முகவரிக்கு அனுப்புங்கள்.`], // REVIEW
  },
  {
    asks: /faltu|bakwas|barbaad|worst|scam/i, section: 'Complaints', question: 'What should ReplyLive say to someone who is unhappy?', finds: /(?:unhappy|naraz|नाराज़).*(?:sorry|माफ़ी)/i,
    say: () => ['Sorry, bura laga sunke. Kya theek nahi laga, bata dijiye.', 'माफ़ कीजिए, सुनकर बुरा लगा। क्या ठीक नहीं लगा, बताइए।', 'I am sorry it let you down. Tell me what went wrong.', 'மன்னிக்கவும், வருத்தமாக இருக்கிறது. எது சரியில்லை என்று சொல்லுங்கள்.'], // REVIEW
  },
  { asks: /refund|रिफंड|ரீஃபண்ட்/i, section: 'Prices', question: 'What should ReplyLive say about refunds?' },
  { asks: /which camera/i, section: 'About me', question: 'Which camera do you use?' },
];
// The word a shorter reply can lose.
export const OPENER = /^(Yes|Haan|हाँ|ஆம்|Sorry|माफ़ कीजिए|மன்னிக்கவும்|Shukriya|शुक्रिया|Thank you for writing|நன்றி)[,.।] /;
export const CLOSER = ['Aur kuch poochna ho toh bata dena.', 'और कुछ पूछना हो तो बताइए।', 'Ask me if anything else comes up.', 'வேறு கேள்வி இருந்தால் கேளுங்கள்.']; // REVIEW

// ?for=food, on the landing page and on /demo. Anything else is Teaching.
export const nicheIn = (search) => {
  const id = new URLSearchParams(search).get('for');
  return Object.keys(NICHES).includes(id) ? id : 'teaching';
};
