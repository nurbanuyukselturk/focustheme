import { BotanicalSpecies } from '../types';

export const BOTANICAL_SPECIES: BotanicalSpecies[] = [
  {
    id: 'olive',
    name: 'Zeytin Fidanı',
    latin: 'Olea europaea',
    tier: 'Başlangıç Türü',
    meaning: 'Sabır, bilgelik ve derin kök salan istikrarın simgesi.',
    cardBg: 'bg-sage/20',
    accentHex: '#A8B58A',
    petalHex: '#2D3A47',
    aiUnlockNote:
      'Harika başlangıç! Zeytin Fidanın toprağa sağlam kök saldı ve ilk olgunluk evresine ulaştı. Şimdi seranda Okaliptüs Dalı filizlenmeye hazır!',
  },
  {
    id: 'eucalyptus',
    name: 'Okaliptüs Dalı',
    latin: 'Eucalyptus globulus',
    tier: '2. Kademe Tür',
    meaning: 'Zihinsel berraklık, tazelenme ve odaklanma gücünü temsil eder.',
    cardBg: 'bg-misty/25',
    accentHex: '#A9B7C6',
    petalHex: '#A8B58A',
    aiUnlockNote:
      'Tebrikler! Okaliptüs Dalın taze yapraklarını tamamen açtı. Zihinsel berraklığın sayesinde artık mis kokulu Lavanta tohumunun kilidi açıldı!',
  },
  {
    id: 'lavender',
    name: 'Lavanta',
    latin: 'Lavandula angustifolia',
    tier: '3. Kademe Tür',
    meaning: 'Sakinlik, stres yönetimi ve düzenli çalışma ritminin sembolüdür.',
    cardBg: 'bg-blush/25',
    accentHex: '#A8B58A',
    petalHex: '#B46A72',
    aiUnlockNote:
      'Muhteşem! Lavanta başakların mor çiçeklerle doldu. Düzenli çalışma ritmin sayesinde şimdi zarif Şakayık türünün kilidi açıldı!',
  },
  {
    id: 'peony',
    name: 'Şakayık',
    latin: 'Paeonia lactiflora',
    tier: '4. Kademe Tür',
    meaning: 'Emeklerin karşılığını alma, zarafet ve üretkenlik ödülüdür.',
    cardBg: 'bg-blush/40',
    accentHex: '#F7C8D3',
    petalHex: '#B46A72',
    aiUnlockNote:
      'Katmerli Şakayığın göz alıcı biçimde açtı! Gösterdiğin kararlılık seranda asil Beyaz Lilyum türünün kilidini açtı!',
  },
  {
    id: 'lily',
    name: 'Beyaz Lilyum',
    latin: 'Lilium candidum',
    tier: '5. Kademe Tür',
    meaning: 'Yüksek konsantrasyon, saf hedefler ve disiplinli ilerleyiş.',
    cardBg: 'bg-vanilla',
    accentHex: '#A8B58A',
    petalHex: '#F7C8D3',
    aiUnlockNote:
      'Harika gidiyorsun! Beyaz Lilyum tam çiçeklenmeye ulaştı. Şimdi seranda Mavi Ortanca filizlenmeye başlıyor!',
  },
  {
    id: 'hydrangea',
    name: 'Mavi Ortanca',
    latin: 'Hydrangea macrophylla',
    tier: '6. Kademe Tür',
    meaning: 'Derin anlayış, uyum sağlama ve bilgi birikimini birleştirme.',
    cardBg: 'bg-misty/35',
    accentHex: '#A9B7C6',
    petalHex: '#2D3A47',
    aiUnlockNote:
      'Mavi Ortancan dolgun çiçek kümeleriyle seranı süsledi! Bu başarının ardından baharın müjdecisi Kiraz Çiçeği kilidi açıldı!',
  },
  {
    id: 'sakura',
    name: 'Kiraz Çiçeği',
    latin: 'Prunus serrulata',
    tier: '7. Kademe Tür',
    meaning: 'Anı değerlendirme, estetik üretim ve sürekli yenilenme.',
    cardBg: 'bg-blush/45',
    accentHex: '#F7C8D3',
    petalHex: '#B46A72',
    aiUnlockNote:
      'Kiraz Çiçeğin tüm dallarıyla açtı! Disiplinin sayesinde milyonlarca yıllık bilgelik ağacı Ginkgo Biloba kilidi açıldı!',
  },
  {
    id: 'ginkgo',
    name: 'Ginkgo Biloba',
    latin: 'Ginkgo biloba',
    tier: '8. Kademe Tür',
    meaning: 'Dayanıklılık, uzun vadeli hafıza ve sarsılmaz azim.',
    cardBg: 'bg-sage/30',
    accentHex: '#A8B58A',
    petalHex: '#2D3A47',
    aiUnlockNote:
      'Ginkgo Biloba fidanın altın yapraklarıyla olgunlaştı! Sıradaki nadir türün: Beyaz Kamelya!',
  },
  {
    id: 'camellia',
    name: 'Beyaz Kamelya',
    latin: 'Camellia japonica',
    tier: '9. Kademe Nadir Tür',
    meaning: 'Zorluklara rağmen açan çiçek; kusursuz planlama ve özveri.',
    cardBg: 'bg-cardwhite',
    accentHex: '#F7C8D3',
    petalHex: '#A8B58A',
    aiUnlockNote:
      'Beyaz Kamelyan tam olgunluğa erişti! Koleksiyonunun en seçkin türlerinden Japon Akçaağacı artık seranda!',
  },
  {
    id: 'maple',
    name: 'Japon Akçaağacı',
    latin: 'Acer palmatum',
    tier: '10. Kademe Nadir Tür',
    meaning: 'Denge, dönüşüm ve ustalık seviyesine geçiş.',
    cardBg: 'bg-blush/35',
    accentHex: '#B46A72',
    petalHex: '#F7C8D3',
    aiUnlockNote:
      'Japon Akçaağacın kızıl yapraklarıyla görkemli bir forma ulaştı! Efsanevi Altın Orkide tohumunun kilidi açıldı!',
  },
  {
    id: 'orchid',
    name: 'Altın Orkide',
    latin: 'Phalaenopsis aurea',
    tier: '11. Kademe Efsanevi Tür',
    meaning: 'Nadir başarı, derin uzmanlık ve yüksek odak ustalığı.',
    cardBg: 'bg-vanilla',
    accentHex: '#B46A72',
    petalHex: '#A8B58A',
    aiUnlockNote:
      'İnanılmaz bir istikrar! Altın Orkiden çiçek açtı ve koleksiyonun final tacı olan Gece Yasemini kilidi açıldı!',
  },
  {
    id: 'jasmine',
    name: 'Gece Yasemini',
    latin: 'Cestrum nocturnum',
    tier: '12. Kademe Ustalık Tacı',
    meaning: 'Herbaryum koleksiyonunun zirvesi; hedef odaklı yaşam ustalığı.',
    cardBg: 'bg-sage/35',
    accentHex: '#A8B58A',
    petalHex: '#F7C8D3',
    aiUnlockNote:
      'Tebrikler! Dijital Serandaki 12 botanik türünün tamamını başarıyla büyüttün ve Herbaryum Ustalığı unvanını kazandın!',
  },
];

export function getGrowthStageInfo(pct: number): { stage: 1 | 2 | 3 | 4; label: string } {
  if (pct < 25) return { stage: 1, label: 'Evre 1/4: Tohum' };
  if (pct < 60) return { stage: 2, label: 'Evre 2/4: Filizlenme' };
  if (pct < 95) return { stage: 3, label: 'Evre 3/4: Yapraklı Dal' };
  return { stage: 4, label: 'Evre 4/4: Tam Çiçeklenme' };
}
