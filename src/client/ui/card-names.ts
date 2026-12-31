import type { ChanceCard } from "../../shared/engine/index.js";
import { isVietnamBoard, translate as t } from "../i18n.js";

type CardNames = [fr: string, en: string, vi: string];
const names: Record<ChanceCard, CardNames> = {
  "City Auction": ["Enchères en ville", "City Auction", "Đấu giá đất phố"],
  "Beach Auction": ["Enchères à la plage", "Beach Auction", "Đấu giá biển"],
  "Lucky Envelope": ["Enveloppe rouge", "Lucky Envelope", "Lì xì"],
  "Night Market": ["Marché de nuit", "Night Market", "Chợ đêm"],
  "Bank Dividend": ["Dividende", "Bank Dividend", "Cổ tức ngân hàng"],
  "Tourist Season": ["Haute saison", "Tourist Season", "Mùa du lịch"],
  "Express Train": ["Train express", "Express Train", "Tàu tốc hành"],
  "Beach Break": ["Vacances à la mer", "Beach Break", "Kỳ nghỉ biển"],
  "Heritage Fund": ["Fonds du patrimoine", "Heritage Fund", "Quỹ bảo tồn"],
  "Street Repairs": ["Travaux de voirie", "Street Repairs", "Sửa đường"],
  Monsoon: ["Mousson", "Monsoon", "Mưa lớn"],
  "Lantern Festival": [
    "Fête des lanternes",
    "Lantern Festival",
    "Lễ hội đèn lồng",
  ],
  "Grand Tour": ["Grand tour", "Grand Tour", "Vòng quanh thế giới"],
  Stranded: ["Naufrage", "Stranded", "Mắc kẹt"],
  "Jet Set": ["Jet-set", "Jet Set", "Chuyến bay"],
  "Stadium Call": [
    "Direction le championnat",
    "Championship call",
    "Lời mời đăng cai",
  ],
  Windfall: ["Bonne fortune", "Windfall", "Lộc trời"],
  "Parking Fine": ["Stationnement", "Parking fine", "Phạt đỗ xe"],
  Birthday: ["Anniversaire", "Birthday", "Sinh nhật"],
  Audit: ["Contrôle fiscal", "Tax audit", "Kiểm tra thuế"],
  "Guardian Angel": ["Ange gardien", "Guardian angel", "Thiên thần hộ mệnh"],
  Coupon: ["Bon de réduction", "Rent coupon", "Phiếu giảm tiền thuê"],
  Earthquake: ["Tremblement de terre", "Earthquake", "Động đất"],
  "Land Swap": ["Échange de terrain", "Land swap", "Đổi đất"],
  Detour: ["Détour", "Detour", "Đường vòng"],
  Contractor: ["Coup de pouce", "Contractor", "Nhà thầu"],
  "Rescue Boat": ["Bateau de secours", "Rescue boat", "Tàu cứu hộ"],
  Escape: ["Carte d’évasion", "Escape card", "Thẻ thoát đảo"],
  Charity: ["Solidarité", "Charity", "Từ thiện"],
  Tailwind: ["Vent arrière", "Tailwind", "Thuận gió"],
  "Power Cut": ["Coupure de courant", "Power cut", "Mất điện"],
  "Forced Sale": ["Vente forcée", "Forced sale", "Bán bắt buộc"],
  Shield: ["Bouclier", "Shield", "Lá chắn"],
  Patron: ["Mécène", "Patron", "Nhà tài trợ"],
  "Fan Trip": ["Supporters", "Fan trip", "Cổ động viên"],
  Gift: ["Cadeau", "Gift", "Quà tặng"],
  "Roll Again": ["Rejouez", "Roll again", "Gieo lần nữa"],
  "Milk Tea Mistake": [
    "100 thés au lait par erreur",
    "100 Milk Teas by Mistake",
    "Đặt nhầm 100 ly trà sữa",
  ],
  "Unread Terms": [
    "CGU non lues",
    "Unread Terms",
    "Bấm đồng ý không đọc điều khoản",
  ],
  "Wrong Restroom": [
    "Mauvaises toilettes",
    "Wrong Restroom",
    "Đi lộn nhà vệ sinh",
  ],
  "Drunk Home": ["Rentré ivre", "Drunk Walk Home", "Nhậu say về nhầm nhà"],
  "Wrong Boss Text": [
    "Message au patron",
    "Wrong Text to Boss",
    "Gửi tin nhắn nhầm cho sếp",
  ],
  "Dawn Karaoke": ["Karaoké à 5h", "5 AM Karaoke", "Mở loa kéo lúc 5 giờ sáng"],
  "Neighbor's Kid": [
    "L'enfant du voisin",
    "Neighbor's Kid",
    "Mẹ so sánh con nhà người ta",
  ],
  "Water Balloon": ["Bombe à eau", "Water Balloon", "Bom nước"],
  "Cursed Photo": [
    "Photo compromettante",
    "Cursed Photo",
    "Đăng ảnh dìm bạn bè",
  ],
  "Market Debt Call": [
    "Dette au marché",
    "Market Debt Call",
    "Réo nợ giữa chợ",
  ],
  "Hood Lottery": ["Loterie du quartier", "Hood Lottery", "Xổ số xóm"],
  "Blackout Hood": [
    "Panne de secteur",
    "Neighborhood Blackout",
    "Cúp điện cả xóm",
  ],
  "Mass Move": ["Déménagement général", "Mass Move", "Chuyển nhà tập thể"],
  "Village Wedding": [
    "Mariage au village",
    "Village Wedding",
    "Đám cưới đầu làng",
  ],
  "Fake Robin Hood": [
    "Faux Robin des Bois",
    "Fake Robin Hood",
    "Robin Hood rởm",
  ],
  "Found Wallet": ["Portefeuille trouvé", "Found a Wallet", "Lượm được ví"],
  "Crush Replied": [
    "Votre crush répond",
    "Crush Replied",
    "Được crush nhắn tin",
  ],
  "Wedding Crasher": [
    "Incognito au mariage",
    "Wedding Crasher",
    "Ăn ké tiệc cưới",
  ],
  "Scrap Sale": ["Vente de ferraille", "Scrap Sale", "Bán ve chai"],
  "Dog Chase": ["Chien de garde", "Dog Chase", "Thả chó đuổi"],
  "Cash on Delivery": ["Colis piégé", "Cash on Delivery", "Bom hàng COD"],
  "Raise Road": ["Route barrée", "Raise Road", "Nâng đường chặn lối"],
  "Land Tour": ["Visite immobilière", "Land Tour", "Đi xem đất"],
  "Film Crew": ["Tournage", "Film Crew", "Cho đoàn phim thuê nhà"],
  "Brick Delivery": [
    "Livraison de briques",
    "Brick Delivery",
    "Ba má gửi gạch",
  ],
  "Wrong Address": ["Mauvaise adresse", "Wrong Address", "Thợ xây nhầm nhà"],
  "Bubble Tea Roof": [
    "Un étage pour du thé",
    "Bubble Tea Roof",
    "Bán mái uống trà sữa",
  ],
  "Fortune Teller": [
    "Bonne voyante",
    "Accurate Fortune Teller",
    "Thầy bói phán đúng",
  ],
};

// Keep the French lookup available to existing importers.
export const CARD_NAMES = Object.fromEntries(
  Object.entries(names).map(([card, [fr]]) => [card, fr]),
) as Record<ChanceCard, string>;

export function cardName(card: ChanceCard): string {
  if (isVietnamBoard()) {
    switch (card) {
      case "Escape":
        return t("Sortie de prison", "Get out of jail", "Thẻ ra tù");
      case "Stranded":
        return "Nhà tù Hỏa Lò";
      case "Stadium Call":
        return "Concert";
      case "Jet Set":
        return "Sân bay Tân Sơn Nhất";
      case "Rescue Boat":
        return t("Amnistie", "Amnesty", "Lệnh ân xá");
      case "Fan Trip":
        return t("En tournée", "On tour", "Đi xem Concert");
    }
  }
  return t(...names[card]);
}
