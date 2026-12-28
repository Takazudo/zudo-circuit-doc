// Keys are the header's categoryMatch values. `items: []` keeps the filesystem
// tree, and "configured" makes each section the furthest "Broaden tree" can go.
import type { SidebarDefinition, SidebarsConfig } from "@takazudo/zudo-doc/sidebar-utils";

const section = (): SidebarDefinition => ({ items: [], scopeRoot: "configured" });

const sidebars: SidebarsConfig = {
  "getting-started": section(),
  concepts: section(),
  workflows: section(),
  claude: section(),
  "model-viewer": section(),
  reference: section(),
  changelog: section(),
};

export default sidebars;
