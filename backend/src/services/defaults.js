export const QUEST_SKIP_COST_GALLEONS = 35;
export const STARTING_GALLEONS = 50;

export const DEFAULT_QUEST_DEFS = [
  { id: "tweet", title: "ارسال 1 توییت", target: 1, unit: "توییت", reward: 15, galleons: 0, step: 1, icon: "📜" },
  { id: "book", title: "خواندن 5 صفحه کتاب(ذکر اسم کتاب و یه جمله از کتاب)", target: 5, unit: "صفحه", reward: 20, galleons: 0, step: 5, icon: "📖" },
  { id: "globalChat", title: "ارسال 3 پیام در چت تالار بزرگ", target: 3, unit: "پیام", reward: 10, galleons: 0, step: 1, icon: "🦉" },
];

export const DEFAULT_RIDDLES = [
  {
    q: "بال دارم ولی پرنده نیستم، پیام می‌برم ولی زبان ندارم. هر صبحگاه از برج‌های قلعه پرواز می‌کنم و نامه‌ها را به دست می‌سپارم. کیستم؟",
    hint: "نام پرنده‌ای است که اهل هاگوارتز برای نامه‌نگاری از آن استفاده می‌کنند.",
    answers: ["جغد", "جغد پیام‌رسان", "جغد نامه‌بر"],
    reward: 30,
    galleons: 0,
  },
  {
    q: "توپی کوچک بال‌دارم؛ هر کس مرا بگیرد، تیمش پیروز می‌شود و بازی پایان می‌یابد. در مسابقهٔ کوئیدیچ تنها یک بار در هر بازی ظاهر می‌شوم. کیستم؟",
    hint: "نامش با «اس» شروع می‌شود و با «چ» تمام می‌شود.",
    answers: ["اسنیچ", "اسنیچ طلایی", "snitch", "گلدن اسنیچ"],
    reward: 30,
    galleons: 0,
  },
  {
    q: "کلاهی مرا انتخاب می‌کند، نه من آن را. نه تاجی دارم نه گنجی، اما بزرگی من در شجاعت قلبم است و نامم بر سپر تالار بزرگ می‌درخشد. کیستم؟",
    hint: "یکی از چهار دانشکدهٔ هاگوارتز با نماد شیر.",
    answers: ["گریفیندور", "gryffindor", "کلاه گریفیندور"],
    reward: 30,
    galleons: 0,
  },
  {
    q: "دو بال دارم ولی پرواز نمی‌کنم، سخن می‌گویم ولی صدایی ندارم. وقتی مرا می‌بینی، چهرهٔ امروزت را در من می‌بینی و رازهای زیادی از من پنهان است. کیستم؟",
    hint: "در اتاقی متروک از قلعه پنهان است و نامش با «آ» شروع می‌شود.",
    answers: ["آینه", "آینه اریز", "آیینه", "آیینه اریز"],
    reward: 30,
    galleons: 0,
  },
  {
    q: "چوبی هستم ولی درخت نیستم، درونم رگه‌هایی از نیروی جادو خوابیده است. بدون من حتی لوموس هم روشن نخواهد شد. کیستم؟",
    hint: "هر جادوگر آن را با خود حمل می‌کند و در فارسی به آن «چوب…» می‌گویند.",
    answers: ["عصا", "عصای جادویی", "چوبدست", "چوبدستی", "عصای جادو"],
    reward: 30,
    galleons: 0,
  },
];

export const DEFAULT_STAFF_ACCOUNTS = [
  {
    username: "AlbusPercivalWulfricBrianDumbledore",
    email: "albus.dumbledore@watchhouse.local",
    displayName: "آلبوس دامبلدور",
    house: "gryffindor",
    role: "full",
    adminHouse: "gryffindor",
    passwordKey: "dumbledore",
  },
  {
    username: "SeverusSnape",
    email: "severus.snape@watchhouse.local",
    displayName: "سوروس اسنیپ",
    house: "slytherin",
    role: "house",
    adminHouse: "slytherin",
    passwordKey: "snape",
  },
  {
    username: "MinervaMcGonagall",
    email: "minerva.mcgonagall@watchhouse.local",
    displayName: "مینروا مک‌گونگال",
    house: "gryffindor",
    role: "house",
    adminHouse: "gryffindor",
    passwordKey: "mcgonagall",
  },
  {
    username: "FiliusFlitwick",
    email: "filius.flitwick@watchhouse.local",
    displayName: "فیلیوس فلیت‌ویک",
    house: "ravenclaw",
    role: "house",
    adminHouse: "ravenclaw",
    passwordKey: "flitwick",
  },
  {
    username: "PomonaSprout",
    email: "pomona.sprout@watchhouse.local",
    displayName: "پومونا اسپراوت",
    house: "hufflepuff",
    role: "house",
    adminHouse: "hufflepuff",
    passwordKey: "sprout",
  },
];

export const DEFAULT_SEED_MEMBERS = [
  { id: "member_hermione", username: "hermione_granger", email: "hermione@watchhouse.local", displayName: "هرمیون گرنجر", house: "gryffindor" },
  { id: "member_ron", username: "ron_weasley", email: "ron@watchhouse.local", displayName: "رون ویزلی", house: "gryffindor" },
  { id: "member_ginny", username: "ginny_weasley", email: "ginny@watchhouse.local", displayName: "جینی ویزلی", house: "gryffindor" },
  { id: "member_neville", username: "neville_longbottom", email: "neville@watchhouse.local", displayName: "نویل لانگباتم", house: "gryffindor" },
  { id: "member_cedric", username: "cedric_diggory", email: "cedric@watchhouse.local", displayName: "سدریک دیگوری", house: "hufflepuff" },
  { id: "member_luna", username: "luna_lovegood", email: "luna@watchhouse.local", displayName: "لونا لاوگود", house: "ravenclaw" },
  { id: "member_padma", username: "padma_patil", email: "padma@watchhouse.local", displayName: "پدما پاتیل", house: "ravenclaw" },
  { id: "member_draco", username: "draco_malfoy", email: "draco@watchhouse.local", displayName: "دراکو مالفوی", house: "slytherin" },
];
