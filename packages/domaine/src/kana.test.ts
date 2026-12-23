import { describe, expect, it } from "vitest";
import { romajiVersKana, saisieInvalide } from "./index";

const CAS = `sushi すし|konnichi こんにち|konnichiwa こんにちわ|ippon いっぽん|ryokou りょこう|thi-shatsu てぃーしゃつ|hon ほん|honn ほん|onna おんな|kon'ya こんや|konya こにゃ|hon'ya ほんや
shinbun しんぶん|shimbun しんぶん|samma さんま|kinen きねん|kin'en きんえん|kinnen きんねん|annai あんない|onnna おんな|zannen ざんねん|tennki てんき|tenki てんき|gennki げんき
kitte きって|zasshi ざっし|matcha まっちゃ|maccha まっちゃ|kippu きっぷ|motto もっと|issho いっしょ|gakkou がっこう|chotto ちょっと|happyaku はっぴゃく|kekkon けっこん|beddo べっど|baggu ばっぐ
kyou きょう|kyuu きゅう|shashin しゃしん|chuugoku ちゅうごく|jisho じしょ|jyuu じゅう|juu じゅう|zyuu じゅう|byouin びょういん|ryouri りょうり|hyaku ひゃく|myouji みょうじ|nyuusu にゅうす|gyuunyuu ぎゅうにゅう|pyon ぴょん|sya しゃ|tya ちゃ|cha ちゃ
tsuki つき|tuki つき|si し|shi し|ti ち|chi ち|hu ふ|fu ふ|zi じ|ji じ|di ぢ|du づ|zu ず|wo を|wa わ|wi うぃ|we うぇ
ko-hi- こーひー|ke-ki けーき|bi-ru びーる|pa-thi- ぱーてぃー|fairu ふぁいる|firumu ふぃるむ|fo-ku ふぉーく|che ちぇ|chekku ちぇっく|she-do しぇーど|jetto じぇっと|vaiorin ゔぁいおりん|dhisuku でぃすく|fyu- ふゅー
okaasan おかあさん|oniisan おにいさん|onn おん|sensei せんせい|ookii おおきい|toukyou とうきょう|oosaka おおさか|yuubinkyoku ゆうびんきょく|kouen こうえん|en えん|ringo りんご|ginkou ぎんこう|sanpo さんぽ|pan ぱん|denwa でんわ|bangou ばんごう
xtsu っ|ltu っ|xya ゃ|la ぁ|taberu たべる|yomu よむ|kaku かく|oyogu およぐ|matsu まつ|shinu しぬ|asobu あそぶ|kau かう|hanasu はなす|iku いく|kuru くる|suru する|benkyousuru べんきょうする
たべる たべる|タベル たべる|taべru たべる|TABERU たべる|ｔａｂｅｒｕ たべる|コーヒー こーひー|ohayou おはよう|gozaimasu ございます|nani なに|nan なん|kin'youbi きんようび|sen'en せんえん|ten'in てんいん`
  .split(/[|\n]/).map((l) => l.split(" ") as [string, string]);

describe("T-KANA-01 : conversion de référence", () => {
  it("au moins 100 cas", () => expect(CAS.length).toBeGreaterThanOrEqual(100));
  it.each(CAS)("%s → %s", (r, k) => expect(romajiVersKana(r)).toBe(k));
});
describe("saisie incomplète", () => {
  it("n'est pas comptée comme une faute", () => {
    expect(saisieInvalide(romajiVersKana("taber"))).toMatch(/« r »/);
    expect(saisieInvalide("食べる")).toMatch(/kanji/);
    expect(saisieInvalide("")).not.toBeNull();
    expect(saisieInvalide("たべる")).toBeNull();
  });
});
