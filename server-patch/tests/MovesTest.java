import net.server.bots.Moves;
import net.server.bots.Platforms;
import net.server.bots.Platforms.Seg;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Builds the jump / drop / ladder links for real maps and checks them:
 * every link lands on the platform it claims, paths are well formed, and most monster platforms can be
 * reached from the map's main platform.
 * Usage: java MovesTest <map .img.xml>...
 */
public class MovesTest {
    static final Pattern BLOCK = Pattern.compile("<imgdir name=\"(\\d+)\">((?:\\s*<int name=\"[^\"]+\" value=\"-?\\d+\"/>)+)\\s*</imgdir>");
    static final Pattern INT = Pattern.compile("<int name=\"([^\"]+)\" value=\"(-?\\d+)\"/>");

    static Map<String, Integer> ints(String body) {
        Map<String, Integer> m = new HashMap<>();
        Matcher i = INT.matcher(body);
        while (i.find()) m.put(i.group(1), Integer.parseInt(i.group(2)));
        return m;
    }

    static String section(String xml, String name) {
        int a = xml.indexOf("<imgdir name=\"" + name + "\">");
        if (a < 0) return "";
        int depth = 0;
        Matcher t = Pattern.compile("<imgdir[^>]*?(/?)>|</imgdir>").matcher(xml);
        t.region(a, xml.length());
        while (t.find()) {
            if (t.group().startsWith("</")) { if (--depth == 0) return xml.substring(a, t.end()); }
            else if (!"/".equals(t.group(1))) depth++;
        }
        return xml.substring(a);
    }

    static List<Seg> footholds(String xml) {
        List<Seg> out = new ArrayList<>();
        Matcher m = BLOCK.matcher(section(xml, "foothold"));
        while (m.find()) {
            Map<String, Integer> v = ints(m.group(2));
            if (!v.containsKey("x1")) continue;
            out.add(new Seg(Integer.parseInt(m.group(1)), v.get("x1"), v.get("y1"), v.get("x2"), v.get("y2"),
                    v.getOrDefault("prev", 0), v.getOrDefault("next", 0),
                    v.getOrDefault("forbidFallDown", 0) != 0, v.getOrDefault("cantThrough", 0) != 0));
        }
        return out;
    }

    static List<Platforms.Rope> ropes(String xml) {
        List<Platforms.Rope> out = new ArrayList<>();
        Matcher m = BLOCK.matcher(section(xml, "ladderRope"));
        while (m.find()) {
            Map<String, Integer> v = ints(m.group(2));
            if (!v.containsKey("x")) continue;
            out.add(new Platforms.Rope(v.get("x"), v.get("y1"), v.get("y2"), v.getOrDefault("l", 0) != 0, v.getOrDefault("uf", 1) != 0));
        }
        return out;
    }

    /** Portals that lead to another portal on the same map. */
    static List<Platforms.InnerPortal> portals(String xml, int mapId) {
        Map<String, int[]> byName = new HashMap<>();
        List<String[]> raw = new ArrayList<>();
        Matcher m = Pattern.compile("<imgdir name=\"\\d+\">(.*?)</imgdir>", Pattern.DOTALL).matcher(section(xml, "portal"));
        while (m.find()) {
            Map<String, String> v = new HashMap<>();
            Matcher a = Pattern.compile("name=\"(\\w+)\" value=\"([^\"]*)\"").matcher(m.group(1));
            while (a.find()) v.put(a.group(1), a.group(2));
            if (!v.containsKey("x")) continue;
            byName.putIfAbsent(v.getOrDefault("pn", ""), new int[]{Integer.parseInt(v.get("x")), Integer.parseInt(v.get("y"))});
            raw.add(new String[]{v.get("x"), v.get("y"), v.getOrDefault("tm", ""), v.getOrDefault("tn", "")});
        }
        List<Platforms.InnerPortal> out = new ArrayList<>();
        for (String[] r : raw) {
            int[] to = byName.get(r[3]);
            if (r[2].equals(String.valueOf(mapId)) && to != null) {
                out.add(new Platforms.InnerPortal(Integer.parseInt(r[0]), Integer.parseInt(r[1]), to[0], to[1]));
            }
        }
        return out;
    }

    static List<int[]> mobs(String xml) {
        List<int[]> out = new ArrayList<>();
        Matcher m = Pattern.compile("<string name=\"type\" value=\"m\"/>\\s*<string name=\"id\" value=\"\\d+\"/>((?:\\s*<int name=\"[^\"]+\" value=\"-?\\d+\"/>)+)").matcher(section(xml, "life"));
        while (m.find()) {
            Map<String, Integer> v = ints(m.group(1));
            out.add(new int[]{v.get("x"), v.getOrDefault("cy", v.get("y"))});
        }
        return out;
    }

    public static void main(String[] args) throws Exception {
        int fails = 0;
        for (String f : args) {
            String xml = Files.readString(Path.of(f));
            int mapId = Integer.parseInt(Path.of(f).getFileName().toString().replaceAll("\\D.*", ""));
            Platforms p = Platforms.build(footholds(xml), ropes(xml), portals(xml, mapId));
            long t0 = System.nanoTime();
            Map<Platforms.Chain, List<Moves.Link>> g = p.links();
            long ms = (System.nanoTime() - t0) / 1_000_000;

            Map<Moves.Kind, Integer> kinds = new EnumMap<>(Moves.Kind.class);
            for (List<Moves.Link> ls : g.values()) {
                for (Moves.Link l : ls) {
                    kinds.merge(l.kind(), 1, Integer::sum);
                    // the path ends standing on the destination platform
                    Moves.Step last = l.steps().get(l.steps().size() - 1);
                    if (!l.to().holds(last.x(), last.y(), 2)) { System.out.println("  FAIL lands off its platform " + l.kind() + " at " + last); fails++; }
                    if (l.fromX() < l.from().minX - 1 || l.fromX() > l.from().maxX + 1) { System.out.println("  FAIL takes off outside its platform " + l.kind()); fails++; }
                    if (l.steps().size() > 120) { System.out.println("  FAIL too many steps " + l.steps().size()); fails++; }
                    int sum = 0;
                    for (Moves.Step s : l.steps()) {
                        if (s.ms() <= 0 || s.ms() > 30000) { System.out.println("  FAIL step duration " + s.ms()); fails++; }
                        sum += s.ms();
                    }
                    if (sum != l.durationMs()) { System.out.println("  FAIL duration mismatch " + sum + " vs " + l.durationMs()); fails++; }
                }
            }

            // reachability: from the platform with the most monsters, how many monster platforms can a bot get to?
            List<Platforms.Chain> walk = p.walkable(120);
            Map<Platforms.Chain, Integer> mobsOn = new IdentityHashMap<>();
            for (int[] mm : mobs(xml)) {
                Platforms.Chain c = p.chainAt(mm[0], mm[1], 20);
                if (c != null) mobsOn.merge(c, 1, Integer::sum);
            }
            Platforms.Chain home = mobsOn.isEmpty() ? (walk.isEmpty() ? null : walk.get(0))
                    : Collections.max(mobsOn.entrySet(), Map.Entry.comparingByValue()).getKey();
            int reach = 0, total = 0, back = 0;
            if (home != null) {
                for (Platforms.Chain c : mobsOn.keySet()) {
                    if (c == home) continue;
                    total++;
                    if (Moves.route(g, home, (home.minX + home.maxX) / 2.0, k -> k == c, 12) != null) reach++;
                    if (Moves.route(g, c, (c.minX + c.maxX) / 2.0, k -> k == home, 12) != null) back++;
                }
            }
            System.out.printf("%s: %d platforms, %d ropes, links %s in %d ms; other monster platforms reachable %d/%d, way back %d/%d%n",
                    Path.of(f).getFileName(), p.chains().size(), ropes(xml).size(), kinds, ms, reach, total, back, total);
            if (total >= 3 && reach < total / 2) { System.out.println("  WARN under half the monster platforms are reachable"); }
        }
        System.out.println(fails == 0 ? "MOVES OK" : ("FAILURES: " + fails));
        if (fails > 0) System.exit(1);
    }
}
