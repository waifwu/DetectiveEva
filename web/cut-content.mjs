// What was cut from the game but is on the disc in a state that can be shown: for the pages of EXTRA. Each piece has a
// `label` and `about`, both Japanese, and `gloss`, the English for screen readers. It is one of these:
//
// - `scene`: the name of a script that nothing leads to, or one that `cut-scripts.mjs` puts together. A place with
//   `steps` comes again for each of them: they say how far the story is
// - `cutscene`: the number of one in 3D
// - `pictures`: those that nothing shows. A number is an event picture (`cg`)
// - `item`: the number of a piece of evidence that nobody ever gets
// - `fight`: the number of a fight. None of them was ever finished, and here they are as they were left
// - `codes`: how the names of recordings begin that nothing plays, or null for all that no other piece has

const DELETED = {
  head: '削除された会話',
  entries: [
    {
      id: 'sorry',
      scene: 'cut/sorry',
      label: '綾波さん、ありがとう',
      gloss: 'Deleted scene: Shinji thanks Rei in the hospital',
      about: '病院でシンジがレイに謝り、礼を言う会話です。\nスクリプトに「削除しました」とあります。音声つき。',
    },
    {
      id: 'gun',
      scene: 'cut/gun',
      label: 'ロンギヌスガン',
      gloss: 'Deleted scene: Misato gives Shinji a gun that the game never uses',
      about: 'ミサトがシンジに渡すはずだった、身を守るための銃。\n「使ってないのでカット」とメモがあります。音声つき。',
    },
    {
      id: 'map',
      scene: 'cut/map',
      label: '街の地図',
      gloss: 'Deleted scene: Kensuke sends Shinji to buy a map, and it is sold out',
      about: 'ケンスケにすすめられて、シンジは地図を買いに行きます。\nでも、本屋では売り切れでした。音声つき。',
    },
    {
      id: 'tooth',
      scene: 'cut/tooth',
      label: '参号機の抜歯',
      gloss: 'Deleted scene: pulling the bad tooth of Unit-03, in an early version of a 3D scene',
      about: '本編の３Ｄイベントの初期版です。歯を抜くくだりの\n音声つきの会話６つは、本編にありません。\nディスクにないＣＧがあり、その間は画面が黒くなります。',
    },
    {
      id: 'plug',
      scene: 'cut/plug',
      label: 'エヴァの中の二人',
      gloss: 'Early version of a 3D scene: Toji and Kensuke in the cockpit of Unit-01',
      about: 'トウジとケンスケが初号機に乗る場面の初期版です。\n本編にない音声つきのセリフがあります。\nＣＧはディスクになく、画面はほとんど黒いままです。',
    },
    {
      id: 'lines',
      scene: 'cut/lines',
      label: '削除されたセリフ集',
      gloss: 'Twelve single lines that were recorded and then deleted',
      about: '収録後に削除されたセリフ１２個を、章の順に流します。\nもとの場面の絵がないものは、黒い画面で流れます。',
    },
  ],
};

const UNREACHED = {
  head: '見られない場面',
  entries: [
    {
      id: 'deputy',
      scene: 'cut/deputy',
      label: '副司令と話す',
      gloss: 'Unreachable scene: Fuyutsuki tells Shinji why his father had enemies',
      about: '冬月がシンジに、ゲンドウに敵が多かった理由を語ります。\nこの時点で発令所へ行く道がなく、本編では見られません。\n音声は収録されていません。',
    },
    {
      id: 'ward',
      scene: 'cut/ward',
      label: '病院の廊下で',
      gloss: 'Unreachable scene: Shinji fears that he killed his father',
      about: '「父さんを殺したのは、僕かもしれない」\nこの時点で病院へ戻る道がなく、本編では見られません。\n音声は収録されていません。',
    },
    {
      id: 'miss',
      scene: 'cut/miss',
      label: 'ボウリング失敗',
      gloss: 'Unreachable scene: the last throw at the giant pins misses',
      about: '巨大なピンを倒せなかったときの会話です。音声つき、絵なし。\n本編では失敗するとゲームオーバーになるので、\nここへは来られません。',
    },
    {
      id: 'demo',
      scene: '00/gameshow',
      label: '体験版のエンディング',
      gloss: 'Cut scene: how the trade show demo ended. It has no voices',
      about: 'ゲームショウ体験版の最後の会話です。\n音声は収録されていません。',
    },
    {
      id: 'camera',
      cutscene: 900,
      label: 'カメラのリハーサル',
      gloss: 'Rehearsal of the camera for the opening, around a city in 3D',
      about: 'オープニングのカメラワークを、３Ｄの街で試したものです。\nセリフも音もありません。',
    },
  ],
};

const PLACES = {
  head: '使われなかった場所',
  entries: [
    {
      id: 'roof 1',
      scene: '01/02/15',
      steps: [2001000, 2002000, 2003000, 2005000, 2006000, 2007000, 3001000, 3002000, 3003000, 3004000, 3005000, 3007000],
      label: '屋上（第１話）',
      gloss: 'Cut place: the school roof in chapter 1',
      about: '第１話の校舎の屋上。背景の絵はディスクにありません。\n「移動」で出るたびに、話の次の段階でもう一度始まります。\n全部で１２段階。音声は収録されていません。',
    },
    {
      id: 'staff',
      scene: '05/01/13',
      steps: [5001000, 5003000, 5004000, 5005000, 5006000, 5007000],
      label: '職員室',
      gloss: 'Cut place: the staff room in chapter 2',
      about: '第２話の職員室。背景の絵は指定されていません。\n「移動」で出るたびに、話の次の段階でもう一度始まります。\n全部で６段階。音声は収録されていません。',
    },
    {
      id: 'roof 2',
      scene: '05/01/18',
      steps: [5001000, 5003000, 5004000, 5005000, 5006000, 5007000],
      label: '屋上（第２話）',
      gloss: 'Cut place: the school roof in chapter 2',
      about: '第２話の校舎の屋上。背景の絵はディスクにありません。\n「移動」で出るたびに、話の次の段階でもう一度始まります。\n全部で６段階。音声は収録されていません。',
    },
    {
      id: 'art',
      scene: '05/01/19',
      steps: [5001000, 5003000, 5004000, 5005000, 5006000, 5007000],
      label: '美術室',
      gloss: 'Cut place: the art room in chapter 2',
      about: '第２話の美術室。この場所には背景の絵があります。\n「移動」で出るたびに、話の次の段階でもう一度始まります。\n全部で６段階。音声は収録されていません。',
    },
    {
      id: 'street',
      scene: '06/01/15',
      steps: [6001000, 6003000, 6004000, 6005000, 6006000],
      label: '街の通り',
      gloss: 'Cut place: a street in chapter 3',
      about: '第３話の通り。「セリフ追加待ち」のままの所があり、\n背景の絵もありません。「移動」で次の段階に進みます。\n全部で５段階。音声は収録されていません。',
    },
    {
      id: 'station',
      scene: '06/01/18',
      steps: [6001000, 6003000, 6004000, 6005000, 6006000],
      label: '駅の南口',
      gloss: 'Cut place: the south exit of the station in chapter 3',
      about: '第３話の駅の南口。「セリフ追加待ち」のままの所があり、\n背景の絵もありません。「移動」で次の段階に進みます。\n全部で５段階。音声は収録されていません。',
    },
  ],
};

const paths = (folder, names) => names.split(' ').map((name) => `${folder}/${name}`);

const PICTURES = {
  head: '使われなかった絵',
  entries: [
    {
      id: 'pins',
      pictures: [401],
      label: '巨大なピンの前で',
      gloss: 'Unused picture: Shinji, Asuka and Rei in front of the giant pins',
      about: '巨大なピンを見上げるシンジ、アスカ、レイ。\n本編でもギャラリーでも表示されないＣＧです。',
    },
    {
      id: 'monitor',
      pictures: [23, 31, 33],
      label: '発令所のモニター',
      gloss: 'Three unused pictures of the main screen at NERV',
      about: '発令所のモニターに映った場面が３枚。\n本編でもギャラリーでも表示されないＣＧです。',
    },
    {
      id: 'backgrounds',
      pictures: paths('bg', '021 022 035 046 054 059 066 076 081 090 115 143 204 208'),
      label: '背景',
      gloss: 'Fourteen unused backgrounds',
      about: 'どの場面でも使われない背景が１４枚。\n夜の街、夜の学校、碇司令の部屋、ボウリング場など。',
    },
    {
      id: 'faces',
      pictures: paths('std', '001/026 001/028 001/037 002/006 003/024 003/032 003/034 004/012 008/004 009/003 016/008 016/009 '
        + '019/006 019/008 019/009 021/002 050/002 050/003'),
      label: '立ち絵',
      gloss: 'Eighteen unused portraits of characters',
      about: 'どの場面でも使われない立ち絵が１８枚。\nシンジ、レイ、アスカ、カヲルなどの別の表情やポーズです。',
    },
    {
      id: 'cards',
      pictures: [846, 874, 875, 876, 902, 936],
      label: '時刻と字幕のカード',
      gloss: 'Six unused title cards',
      about: 'どの場面でも表示されない字幕のカードが６枚。',
    },
    {
      id: 'episodes',
      pictures: paths('tcg', '809 822 832 835 836 837 872 881 891 898 904 909 916 924 928'),
      label: '失われたカード',
      gloss: 'Fifteen title cards of which only thumbnails are left',
      about: '小さな見本だけが残っているカードが１５枚。\n元の大きさの絵は、もうディスクにありません。',
    },
    {
      id: 'logo',
      pictures: [803],
      label: '初期のタイトルロゴ',
      gloss: 'An early version of the title logo',
      about: '使われなかったタイトルロゴです。',
    },
    {
      id: 'objects',
      pictures: paths('itm', '000 064'),
      label: '証拠の絵',
      gloss: 'Two unused pictures of evidence',
      about: 'どの証拠にも使われない絵が２枚。\n「ＤＡＴＡ」と書かれた端末と、血の中の白い体です。',
    },
  ],
};

const PROTOTYPES = {
  head: '試作の戦闘',
  entries: [
    {
      id: 'fight 7',
      fight: 7,
      label: 'シンジのボウリング',
      gloss: "Prototype fight 7: Shinji can pick up the ball, but not throw it, so it can't be won",
      about: '初号機の代わりにシンジが立っています。ボールは持てますが、\n投げる動作がディスクにないので、勝てません。\nポーズメニューから戻ってください。',
    },
    {
      id: 'fight 9',
      fight: 9,
      label: 'ピンを破壊せよ',
      gloss: 'Prototype fight 9: Units 01 and 02 against the giant pins. The first hit wins',
      about: '初号機と弐号機が巨大なピンに立ち向かいます。\nピンに一撃を当てれば、それで終わりです。\nスクリプトには「９／１８カット」とメモがあります。',
    },
    {
      id: 'fight 17',
      fight: 17,
      label: 'セントラルドグマへ',
      gloss: 'Prototype fight 17: a copy of Unit-01 stands in for the descent into Central Dogma',
      about: 'ドグマへ降りる場面になるはずでした。\n今は仮の相手として、動かない初号機がいるだけです。',
    },
    {
      id: 'fight 18',
      fight: 18,
      label: '弐号機と零号機',
      gloss: 'Prototype fight 18: Units 02 and 00 are still copies of Unit-01, and all three share their health',
      about: '相手は二体とも、まだ仮の初号機のままです。\n体力は三体で一つなので、攻撃すると自分の体力も減ります。',
    },
  ],
};

const EVIDENCE = {
  head: '手に入らない証拠',
  entries: [
    {
      id: 'item 150',
      item: 150,
      label: '証拠：キール',
      gloss: 'Evidence that nobody ever gets: Keel',
      about: '名前も説明も絵も完成していますが、\n本編では手に入りません。',
    },
    {
      id: 'item 151',
      item: 151,
      label: '証拠：リツコ',
      gloss: 'Evidence that nobody ever gets: Ritsuko',
      about: '名前も説明も絵も完成していますが、\n本編では手に入りません。',
    },
  ],
};

const SPEAKERS = [
  ['snj', 'シンジ', 'Shinji'], ['ask', 'アスカ', 'Asuka'], ['rei', 'レイ', 'Rei'], ['kwr', 'カヲル', 'Kaworu'],
  ['mst', 'ミサト', 'Misato'], ['rtk', 'リツコ', 'Ritsuko'], ['gnd', '碇', 'Gendo'], ['kuz', '冬月', 'Fuyutsuki'],
  ['mkt', '日向', 'Hyuga'], ['sgr', '青葉', 'Aoba'], ['may', 'マヤ', 'Maya'], ['ryj', '加持', 'Kaji'],
  ['tuj', 'トウジ', 'Toji'], ['kns', 'ケンスケ', 'Kensuke'], ['hkr', 'ヒカリ', 'Hikari'], ['stk', 'サツキ', 'Satsuki'],
  ['ked', 'カエデ', 'Kaede'], ['mrm', 'マリモ', 'Marimo'], ['ngr', 'ナガラ', 'Nagara'],
];
/** Their names are only in those of the files. */
const STRANGERS = ['onb', 'ona', 'tam', 'tei'];

const RECORDINGS = {
  head: '使われなかった音声',
  entries: [
    ...SPEAKERS.map(([code, label, name]) => ({
      id: code,
      codes: [code],
      label,
      gloss: `Unused recordings of ${name}`,
      about: 'どこからも呼ばれない音声です。\n選ぶたびに、次の一つが流れます。',
    })),
    ...STRANGERS.map((code) => ({
      id: code,
      codes: [code],
      label: `？？？（${code}）`,
      gloss: `Unused recordings of someone unknown: ${code}`,
      about: 'どこからも呼ばれない音声です。誰の声かは、\nディスクのどこにも書かれていません。',
    })),
    {
      id: 'others',
      codes: null,
      label: 'ほかの声',
      gloss: 'All other unused recordings: crowds, NERV staff, narration',
      about: 'どこからも呼ばれない、ほかの音声です。\nガヤ、ネルフの職員、ナレーションなど。',
    },
  ],
};

const PER_PAGE = 8;

const pagesOf = ({ head, entries }) => Array.from({ length: Math.ceil(entries.length / PER_PAGE) }, (_, i) => (
  [{ head, entries: entries.slice(i * PER_PAGE, (i + 1) * PER_PAGE) }]));

/** The pages of EXTRA. Each has one part, or two that stand side by side. */
export const CUT_PAGES = [
  ...[DELETED, UNREACHED, PLACES, PICTURES].flatMap(pagesOf),
  [PROTOTYPES, EVIDENCE],
  ...pagesOf(RECORDINGS),
];

export const CUT_PARTS = [DELETED, UNREACHED, PLACES, PICTURES, PROTOTYPES, EVIDENCE, RECORDINGS];
export const CUT_CONTENT = CUT_PARTS.flatMap(({ entries }) => entries);

const codeOf = (name) => /^[^\d]*/.exec(name)[0];

/** The names of the recordings of a piece. `unheard` are all that nothing plays. */
export function recordingsOf({ codes }, unheard) {
  const taken = new Set(codes ?? RECORDINGS.entries.flatMap((entry) => entry.codes ?? []));
  return unheard.filter((name) => taken.has(codeOf(name)) === Boolean(codes));
}
