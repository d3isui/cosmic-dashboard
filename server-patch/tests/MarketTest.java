import net.server.bots.BotConfig;
import net.server.bots.MarketRules;
import net.server.bots.Platforms;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Shop spots in real Free Market rooms obey the server's own rules (another shop no closer than
 * ~152 px, a portal no closer than 120 px, standing on a floor), prices round sensibly, and the
 * market part of the bot plan parses with its limits applied.
 * Usage: java MarketTest <Free Market room .img.xml>...
 */
public class MarketTest {
    public static void main(String[] args) throws Exception {
        int fails = 0;
        for (String f : args) {
            String xml = Files.readString(Path.of(f));
            Platforms p = Platforms.build(MovesTest.footholds(xml));
            List<int[]> portals = new ArrayList<>();
            Matcher m = Pattern.compile("<imgdir name=\"\\d+\">(.*?)</imgdir>", Pattern.DOTALL).matcher(MovesTest.section(xml, "portal"));
            while (m.find()) {
                Map<String, Integer> v = MovesTest.ints(m.group(1));
                if (v.containsKey("x") && v.getOrDefault("pt", 0) != 0) portals.add(new int[]{v.get("x"), v.get("y")});
            }
            List<MarketRules.Spot> spots = MarketRules.spots(p, portals);
            for (int a = 0; a < spots.size(); a++) {
                MarketRules.Spot s = spots.get(a);
                if (p.chainAt(s.x(), s.y(), 1) == null) { System.out.println("  FAIL spot off the floor " + s); fails++; }
                for (int b = a + 1; b < spots.size(); b++) {
                    MarketRules.Spot t = spots.get(b);
                    double dx = s.x() - t.x(), dy = s.y() - t.y();
                    if (dx * dx + dy * dy <= 23000) { System.out.println("  FAIL spots too close " + s + " " + t); fails++; }
                }
                for (int[] q : portals) {
                    if (Math.hypot(q[0] - s.x(), q[1] - s.y()) < 120) { System.out.println("  FAIL spot by a portal " + s); fails++; }
                }
            }
            System.out.println(Path.of(f).getFileName() + ": " + spots.size() + " shop spots, " + portals.size() + " portals");
            if (spots.size() < 10) { System.out.println("  FAIL too few spots"); fails++; }
        }

        long[][] nice = {{87, 87}, {1234, 1200}, {347_812, 350_000}, {1_999_999, 2_000_000}, {0, 1}, {150, 150}, {1055, 1100}};
        for (long[] c : nice) {
            if (MarketRules.nice(c[0]) != c[1]) { System.out.println("FAIL nice(" + c[0] + ") = " + MarketRules.nice(c[0])); fails++; }
        }

        BotConfig cfg = BotConfig.fromJson("""
                {"enabled":true,"market":{"enabled":true,"rooms":[910000001,910000002,100000000,910000002],
                 "shopsPerRoom":40,"merchantShare":3,"merchantItems":[5030000,2000000],"shopItems":[],
                 "stockKey":"fair|all|1","chat":["hi"],
                 "themes":[{"key":"ammo","weight":5,"titles":["stars & arrows","a very long shop title that goes on"],"min":0,"max":99,
                   "items":[{"id":2060000,"price":2000,"stack":1000,"bmin":1,"bmax":9,"fixed":true},{"id":1302000,"price":50000,"stack":9,"bmax":4},
                            {"id":2000000,"price":0}]},
                  {"key":"empty","titles":["x"],"items":[]}]}}""");
        BotConfig.Market mk = cfg.market;
        check(mk.enabled, "market on");
        check(mk.rooms.equals(List.of(910000001, 910000002)), "rooms filtered to the Free Market " + mk.rooms);
        check(mk.shopsPerRoom == 16 && mk.merchantShare == 1.0, "limits " + mk.shopsPerRoom + " " + mk.merchantShare);
        check(mk.merchantItems.length == 1 && mk.merchantItems[0] == 5030000 && mk.shopItems[0] == 5140000, "storefront items");
        check(mk.themes.size() == 1, "empty theme dropped");
        BotConfig.Theme t = mk.themes.get(0);
        check(t.minItems() == 1 && t.maxItems() == 16, "theme size limits");
        check(t.titles().get(1).length() == 24, "long title cut to 24");
        check(t.items().size() == 2, "item with no price dropped");
        BotConfig.Stock arrows = t.items().get(0);
        check(arrows.stack() == 1000 && arrows.bundlesMax() == 2, "arrows capped at 2000 per listing, got " + arrows.bundlesMax());
        check(arrows.fixed() && arrows.price() == 2000, "a price you set is kept exactly");
        BotConfig.Stock sword = t.items().get(1);
        check(sword.equip() && sword.stack() == 1 && sword.bundlesMax() == 1, "equipment sells one at a time");
        check(!sword.fixed(), "usual prices are not fixed");
        check(mk.shopsFor(1, 1.0) == 16 && mk.shopsFor(2, 0.3) == 5 && mk.shopsFor(3, 0) == 0 && mk.shopsFor(1, 2.0) == 16, "shops per channel");

        fails += failures;
        System.out.println(fails == 0 ? "MARKET OK" : "FAILURES: " + fails);
        if (fails > 0) System.exit(1);
    }

    static int failures;

    static void check(boolean ok, String what) {
        if (!ok) { System.out.println("FAIL " + what); failures++; }
    }
}
