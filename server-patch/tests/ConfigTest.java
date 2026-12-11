import net.server.bots.BotConfig;
import net.server.bots.Json;
import java.util.*;

public class ConfigTest {
    static int fails = 0;
    static void check(boolean ok, String what) { if (!ok) { System.out.println("FAIL " + what); fails++; } }
    public static void main(String[] a) throws Exception {
        Object v = Json.parse("{\"a\":[1,2.5,-3e2,true,false,null,\"x\\\"y\\\\z\\u0041\\n\"],\"b\":{}}");
        Map<?,?> m = (Map<?,?>) v; List<?> arr = (List<?>) m.get("a");
        check(arr.size() == 7, "array size");
        check(((Double) arr.get(2)) == -300.0, "exponent");
        check("x\"y\\zA\n".equals(arr.get(6)), "string escapes: " + arr.get(6));
        for (String bad : new String[]{"{", "[1,]", "{\"a\" 1}", "\"open", "tru", "{} x"}) {
            try { Json.parse(bad); check(false, "should reject " + bad); } catch (IllegalArgumentException ok) {}
        }
        String cfg = "{\"version\":17,\"enabled\":true,\"channels\":{\"1\":1,\"2\":0.3,\"3\":0,\"x\":5},"
            + "\"maps\":[{\"id\":100000000,\"kind\":\"town\",\"count\":10,\"min\":1,\"max\":120},{\"id\":104040000,\"kind\":\"grind\",\"count\":5,\"min\":1,\"max\":12},{\"id\":5,\"count\":0},{\"id\":-1,\"count\":3}],"
            + "\"equips\":[{\"id\":1302000,\"slot\":\"weapon\",\"lv\":0,\"cls\":63,\"wt\":130},{\"id\":1,\"slot\":\"nose\"}],"
            + "\"hair\":{\"m\":[30030],\"f\":[]},\"chat\":{\"town\":[\"hello\",\"\"],\"grind\":[]},"
            + "\"behavior\":{\"chatMinSec\":1,\"chatMaxSec\":2,\"lootChance\":7,\"respawnMinSec\":30,\"respawnMaxSec\":10}}";
        BotConfig c = BotConfig.fromJson(cfg);
        check(c.version == 17 && c.enabled, "version/enabled");
        check(c.maps.size() == 2, "maps filtered: " + c.maps.size());
        check(c.maps.get(0).kind() == BotConfig.Kind.TOWN && c.maps.get(1).kind() == BotConfig.Kind.GRIND, "kinds");
        check(c.desiredCount(c.maps.get(0), 1) == 10 && c.desiredCount(c.maps.get(0), 2) == 3 && c.desiredCount(c.maps.get(0), 3) == 0 && c.desiredCount(c.maps.get(0), 9) == 0, "channel density");
        check(c.gear.size() == 1 && c.gear.get(0).weaponType() == 130, "gear filtered");
        check(c.hairMale.length == 1 && c.hairFemale.length == 3, "empty pool keeps defaults");
        check(c.townChat.equals(List.of("hello")) && !c.grindChat.isEmpty(), "chat lines");
        check(c.chatMinSec == 5 && c.chatMaxSec == 5, "chat clamped: " + c.chatMinSec + "/" + c.chatMaxSec);
        check(c.lootChance == 1.0, "loot clamped");
        check(c.respawnMaxSec >= c.respawnMinSec, "respawn ordered");
        check(BotConfig.slotOf("overall") == -5 && BotConfig.slotOf("weapon") == -11 && BotConfig.slotOf("nose") == 0, "slots");
        System.out.println(fails == 0 ? "CONFIG OK" : "FAILURES " + fails);
        if (fails > 0) System.exit(1);
    }
}
