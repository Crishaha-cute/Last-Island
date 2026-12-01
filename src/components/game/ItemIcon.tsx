import {
  Axe,
  Bandage,
  Box,
  Cherry,
  Cog,
  DoorOpen,
  Droplets,
  Drumstick,
  Fish,
  Flame,
  Gem,
  Hammer,
  Home,
  Leaf,
  Mountain,
  Package,
  Pickaxe,
  RadioTower,
  Shield,
  Square,
  Sword,
  Trees,
  Utensils,
} from 'lucide-react';
import { ITEMS } from '../../shared/gameData.ts';

export function ItemIcon({
  itemId,
  className = 'w-5 h-5',
}: {
  itemId: string;
  className?: string;
}) {
  const def = ITEMS[itemId];
  const key = def?.iconKey ?? itemId;
  const color = def?.color ?? '#e5e7eb';

  const props = { className, style: { color } };

  switch (key) {
    case 'wood':
      return <Trees {...props} />;
    case 'stone':
      return <Mountain {...props} />;
    case 'fiber':
      return <Leaf {...props} />;
    case 'berries':
      return <Cherry {...props} />;
    case 'coconut':
      return <Droplets {...props} />;
    case 'raw_meat':
      return <Drumstick {...props} />;
    case 'cooked_meat':
      return <Utensils {...props} />;
    case 'water':
    case 'canteen':
      return <Droplets {...props} />;
    case 'crystal':
      return <Gem {...props} />;
    case 'scrap':
      return <Cog {...props} />;
    case 'axe':
      return <Axe {...props} />;
    case 'pickaxe':
      return <Pickaxe {...props} />;
    case 'fishing_rod':
      return <Fish {...props} />;
    case 'spear':
    case 'knife':
      return <Sword {...props} />;
    case 'torch':
    case 'campfire':
      return <Flame {...props} />;
    case 'bandage':
      return <Bandage {...props} />;
    case 'chest':
      return <Package {...props} />;
    case 'workbench':
      return <Hammer {...props} />;
    case 'foundation':
    case 'floor':
      return <Square {...props} />;
    case 'wall':
      return <Box {...props} />;
    case 'door':
      return <DoorOpen {...props} />;
    case 'roof':
      return <Home {...props} />;
    case 'palisade':
      return <Shield {...props} />;
    case 'beacon':
      return <RadioTower {...props} />;
    default:
      return <Box {...props} />;
  }
}
