import net.server.bots.Platforms;
import net.server.bots.Platforms.Seg;
import java.nio.file.*;
import java.util.*;
import java.util.regex.*;

public class PlatformsTest {
    static List<Seg> footholds(String xml) {
        int a = xml.indexOf("<imgdir name=\"foothold\">");
        int b = xml.indexOf("<imgdir name=\"ladderRope\">", a);
        if (b < 0) b = xml.length();
        String sec = xml.substring(a, b);
        List<Seg> out = new ArrayList<>();
        Matcher m = Pattern.compile("<imgdir name=\"(\\d+)\">\\s*<int name=\"x1\" value=\"(-?\\d+)\"/>\\s*<int name=\"y1\" value=\"(-?\\d+)\"/>\\s*<int name=\"x2\" value=\"(-?\\d+)\"/>\\s*<int name=\"y2\" value=\"(-?\\d+)\"/>\\s*<int name=\"prev\" value=\"(-?\\d+)\"/>\\s*<int name=\"next\" value=\"(-?\\d+)\"/>").matcher(sec);
        while (m.find()) out.add(new Seg(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3)), Integer.parseInt(m.group(4)), Integer.parseInt(m.group(5)), Integer.parseInt(m.group(6)), Integer.parseInt(m.group(7))));
        return out;
    }
    static List<int[]> mobs(String xml) {
        List<int[]> out = new ArrayList<>();
        Matcher m = Pattern.compile("<string name=\"type\" value=\"m\"/>\\s*<string name=\"id\" value=\"(\\d+)\"/>\\s*<int name=\"x\" value=\"(-?\\d+)\"/>\\s*<int name=\"y\" value=\"(-?\\d+)\"/>\\s*(?:<int name=\"mobTime\" value=\"-?\\d+\"/>\\s*)?(?:<int name=\"f\" value=\"-?\\d+\"/>\\s*)?(?:<int name=\"hide\" value=\"-?\\d+\"/>\\s*)?<int name=\"fh\" value=\"-?\\d+\"/>\\s*<int name=\"cy\" value=\"(-?\\d+)\"/>").matcher(xml);
        while (m.find()) out.add(new int[]{Integer.parseInt(m.group(2)), Integer.parseInt(m.group(4))});
        return out;
    }
    public static void main(String[] args) throws Exception {
        int fails = 0;
        for (String f : args) {
            String xml = Files.readString(Path.of(f));
            List<Seg> segs = footholds(xml);
            Platforms p = Platforms.build(segs);
            List<Platforms.Chain> walk = p.walkable(120);
            int floorSegs = 0; for (Seg s : segs) if (s.x1() < s.x2()) floorSegs++;
            int inChains = 0; for (Platforms.Chain c : p.chains()) inChains += c.segments().size();
            List<int[]> ms = mobs(xml);
            int mobsOnChains = 0;
            for (int[] mm : ms) if (p.chainAt(mm[0], mm[1], 20) != null) mobsOnChains++;
            System.out.printf("%s: %d footholds, %d chains (%d walkable >=120px, longest %dpx), segs in chains %d, mobs on a chain %d/%d%n",
                Path.of(f).getFileName(), segs.size(), p.chains().size(), walk.size(), walk.isEmpty() ? 0 : walk.get(0).length(), inChains, mobsOnChains, ms.size());
            // invariants
            Set<Integer> seen = new HashSet<>();
            for (Platforms.Chain c : p.chains()) {
                List<Seg> ss = c.segments();
                for (int i = 0; i < ss.size(); i++) {
                    Seg s = ss.get(i);
                    if (!seen.add(s.id())) { System.out.println("  FAIL dup seg " + s.id()); fails++; }
                    if (!(s.x1() < s.x2())) { System.out.println("  FAIL non-floor " + s); fails++; }
                    if (i > 0 && (ss.get(i-1).x2() != s.x1() || ss.get(i-1).y2() != s.y1())) { System.out.println("  FAIL gap in chain"); fails++; }
                }
                // yAt continuity: walking in 5px steps never jumps more than 8px vertically
                int prevY = c.yAt(c.minX);
                for (int x = c.minX; x <= c.maxX; x += 5) { int y = c.yAt(x); if (Math.abs(y - prevY) > 8) { System.out.println("  FAIL jump at x=" + x + " " + prevY + "->" + y); fails++; break; } prevY = y; }
                if (c.safeMin() >= c.safeMax() && c.length() >= 120) { System.out.println("  FAIL safe range"); fails++; }
            }
            if (ms.size() > 0 && mobsOnChains < ms.size() * 0.7) { System.out.println("  WARN only " + mobsOnChains + "/" + ms.size() + " mob spawns sit on a walkable chain"); }
        }
        System.out.println(fails == 0 ? "PLATFORMS OK" : ("FAILURES: " + fails));
        if (fails > 0) System.exit(1);
    }
}
