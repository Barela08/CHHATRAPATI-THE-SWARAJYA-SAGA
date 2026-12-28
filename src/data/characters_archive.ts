export interface HistoricalCharacterRecord {
  id: string;
  nameEn: string;
  nameMr: string;
  roleEn: string;
  activePeriod: string;
  keyLocations: string[];
  summary: string;
  portrayalNote: string;
}

export const HISTORICAL_CHARACTERS: HistoricalCharacterRecord[] = [
  {
    id: 'shivaji_maharaj',
    nameEn: 'Chhatrapati Shivaji Maharaj',
    nameMr: 'छत्रपती शिवाजी महाराज',
    roleEn: 'Founder & Sovereign of Swarajya (AI Commander)',
    activePeriod: '1630–1680',
    keyLocations: ['Shivneri', 'Pune', 'Torna', 'Rajgad', 'Pratapgad', 'Panhala', 'Agra', 'Raigad', 'Gingee'],
    summary:
      'Born at Shivneri Fort in 1630, he built the Maratha Swarajya through mountain fortification, agile warfare, naval strategy, and structured civil administration, crowned Chhatrapati at Raigad in 1674.',
    portrayalNote:
      'Always an independent, AI-controlled commander — never directly controlled by the player. No fictional quotes are presented as documented speech.',
  },
  {
    id: 'jijabai',
    nameEn: 'Rajmata Jijabai',
    nameMr: 'राजमाता जिजाबाई',
    roleEn: 'Mother, Mentor & Regent',
    activePeriod: '1598–1674',
    keyLocations: ['Shivneri', 'Pune', 'Lal Mahal', 'Rajgad', 'Raigad'],
    summary:
      'Daughter of Lakhuji Jadhav and wife of Shahaji Raje Bhonsle, she shaped Shivaji Maharaj’s upbringing, justice, and vision of Swarajya, administering Pune and overseeing fort affairs during key campaigns.',
    portrayalNote: 'Portrayed with dignity in early chapters and coronation-era governance scenes.',
  },
  {
    id: 'shahaji_raje',
    nameEn: 'Shahaji Raje Bhonsle',
    nameMr: 'शहाजीराजे भोसले',
    roleEn: 'Maratha General & Jagirdar of Pune',
    activePeriod: '1594–1664',
    keyLocations: ['Pune', 'Bangalore', 'Bijapur', 'Vellore'],
    summary:
      'Accomplished military leader in the Deccan sultanates whose Pune jagir provided the early territorial base for Swarajya.',
    portrayalNote: 'Appears in historical background briefings and early Deccan political context.',
  },
  {
    id: 'sambhaji_maharaj',
    nameEn: 'Chhatrapati Sambhaji Maharaj',
    nameMr: 'छत्रपती संभाजी महाराज',
    roleEn: 'Heir & Second Chhatrapati of Swarajya',
    activePeriod: '1657–1689 (reign 1680–1689)',
    keyLocations: ['Purandar', 'Agra', 'Panhala', 'Raigad'],
    summary:
      'Eldest son of Shivaji Maharaj who accompanied him to Agra in 1666 and succeeded him at Raigad in 1680, continuing the defense of Swarajya against Mughal expansion.',
    portrayalNote: 'Featured in the Agra chapter, final years, and 1680 continuation ending.',
  },
  {
    id: 'baji_prabhu',
    nameEn: 'Baji Prabhu Deshpande',
    nameMr: 'बाजीप्रभू देशपांडे',
    roleEn: 'Commander at Ghodkhind (Pavankhind)',
    activePeriod: 'fl. 1659–1660',
    keyLocations: ['Panhala', 'Pavankhind', 'Vishalgad'],
    summary:
      'Trusted commander who led the rearguard stand in the narrow mountain pass of Ghodkhind (remembered as Pavankhind) in July 1660, enabling Shivaji Maharaj to reach Vishalgad.',
    portrayalNote: 'Central figure of Chapter 4’s cooperative rearguard defense scenario.',
  },
  {
    id: 'tanaji_malusare',
    nameEn: 'Tanaji Malusare',
    nameMr: 'तानाजी मालुसरे',
    roleEn: 'Maratha Subhedar & Companion',
    activePeriod: 'd. 1670',
    keyLocations: ['Sinhagad (Kondhana)', 'Rajgad', 'Konkan'],
    summary:
      'Veteran commander and close companion who led the bold nocturnal climb and recapture of Kondhana (later called Sinhagad) in February 1670, falling in battle.',
    portrayalNote: 'Central figure of the Sinhagad chapter; accounts vary on specific slogans.',
  },
  {
    id: 'netaji_palkar',
    nameEn: 'Netaji Palkar',
    nameMr: 'नेताजी पालकर',
    roleEn: 'Sarnobat (Commander-in-Chief of Cavalry)',
    activePeriod: 'fl. 1650s–1670s',
    keyLocations: ['Pratapgad', 'Panhala', 'Pune', 'Purandar'],
    summary:
      'Early cavalry commander celebrated for rapid mobile raids across the Deccan during the Pratapgad and Panhala campaigns.',
    portrayalNote: 'Featured in cavalry reconnaissance and mobile battlefield operations.',
  },
  {
    id: 'moropant_pingle',
    nameEn: 'Moropant Trimbak Pingle',
    nameMr: 'मोरोपंत त्रिंबक पिंगळे',
    roleEn: 'Peshwa (Chief Minister) & Fort Builder',
    activePeriod: '1620–1683',
    keyLocations: ['Pratapgad', 'Raigad', 'Salher', 'Konkan'],
    summary:
      'Key administrator and engineer who supervised the construction of Pratapgad, organized Swarajya administration, and served in the Ashta Pradhan council.',
    portrayalNote: 'Featured in fort-building, logistics, and governance chapters.',
  },
  {
    id: 'hambirrao_mohite',
    nameEn: 'Hambirrao Mohite',
    nameMr: 'हंबीरराव मोहिते',
    roleEn: 'Sarnobat (Commander-in-Chief)',
    activePeriod: 'd. 1687',
    keyLocations: ['Raigad', 'Gingee', 'Vellore'],
    summary:
      'Appointed Sarnobat after Prataprao Gujar, he led Maratha forces during the southern campaign (Dakshina Digvijaya) and helped stabilize succession in 1680.',
    portrayalNote: 'Featured in late-campaign field operations and the 1680 transition.',
  },
  {
    id: 'yesaji_kank',
    nameEn: 'Yesaji Kank',
    nameMr: 'येसाजी कंक',
    roleEn: 'Commander of Infantry (Sarnobat)',
    activePeriod: 'fl. 1640s–1680s',
    keyLocations: ['Torna', 'Rajgad', 'Javali', 'Gingee'],
    summary:
      'One of Shivaji Maharaj’s earliest Mavla companions who commanded the infantry forces through decades of Swarajya campaigns.',
    portrayalNote: 'Appears from the early Mavla organization onward.',
  },
  {
    id: 'kanhoji_jedhe',
    nameEn: 'Kanhoji Jedhe',
    nameMr: 'कान्होजी जेधे',
    roleEn: 'Deshmukh of Rohidkhore',
    activePeriod: 'fl. 1640s–1660s',
    keyLocations: ['Pune', 'Javali', 'Pratapgad'],
    summary:
      'Influential Maval chieftain whose alliance strengthened Shivaji Maharaj’s coalition of local Deshmukhs against the Adilshahi campaign of Afzal Khan.',
    portrayalNote: 'Referenced in the Jedhe Shakavali chronicle, a key primary dating source.',
  },
  {
    id: 'murarbaji_deshpande',
    nameEn: 'Murarbaji Deshpande',
    nameMr: 'मुरारबाजी देशपांडे',
    roleEn: 'Killedar (Garrison Commander) of Purandar',
    activePeriod: 'd. 1665',
    keyLocations: ['Purandar', 'Vajragad'],
    summary:
      'Defended Purandar Fort against Mirza Raja Jai Singh and Diler Khan’s siege forces in 1665 until he fell in combat, leading up to the Treaty of Purandar.',
    portrayalNote: 'Central figure in the Purandar siege defense scenario.',
  },
  {
    id: 'prataprao_gujar',
    nameEn: 'Prataprao Gujar',
    nameMr: 'प्रतापराव गुजर',
    roleEn: 'Sarnobat (Commander-in-Chief)',
    activePeriod: 'd. 1674',
    keyLocations: ['Salher', 'Nesari', 'Raigad'],
    summary:
      'Dynamic cavalry leader who achieved major victories including Salher (1672) and fell in a courageous charge at Nesari in early 1674.',
    portrayalNote: 'Featured in the 1670–1674 restoration and expansion era.',
  },
];
