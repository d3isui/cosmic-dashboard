package net.server.bots;

import java.util.*;

/**
 * Every job/weapon pair a bot can spawn with gets skills from its own advancement path that its weapon
 * can use, and the skill choice behaves. Lives in the bots package to reach its package-private API.
 */
public class SkillsTest {
    public static void main(String[] args) {
        int fails = 0;
        int[] jobs = {100, 110, 111, 112, 120, 121, 122, 130, 131, 132, 200, 210, 211, 212, 220, 221, 222, 230, 231, 232,
                300, 310, 311, 312, 320, 321, 322, 400, 410, 411, 412, 420, 421, 422, 500, 510, 511, 512, 520, 521, 522};
        for (int job : jobs) {
            for (int wt : BotSkills.weaponTypes(job)) {
                List<BotSkills.Skill> sk = BotSkills.forJob(job, wt);
                if (sk.isEmpty()) { System.out.println("FAIL no skills for job " + job + " weapon " + wt); fails++; }
                for (BotSkills.Skill s : sk) {
                    if (!s.fits(wt)) { System.out.println("FAIL weapon " + wt + " can't use " + s.id()); fails++; }
                    if (s.id() / 1000000 != job / 100) { System.out.println("FAIL " + s.id() + " is not a " + job + " skill"); fails++; }
                    int lv = s.levelFor(job % 10 == 2 ? 150 : job % 10 == 1 ? 90 : 40);
                    if (lv < 1 || lv > s.maxLevel()) { System.out.println("FAIL level " + lv + " for " + s.id()); fails++; }
                }
                // the newest job's skills should show up in practice
                Map<Integer, Integer> seen = new HashMap<>();
                for (int k = 0; k < 2000; k++) {
                    BotSkills.Skill s = BotSkills.pick(sk, job / 100 == 2, 0, Long.MAX_VALUE);
                    if (s != null) seen.merge(s.tier(), 1, Integer::sum);
                    if (s != null && s.ultimate()) { System.out.println("FAIL ultimate picked while cooling down"); fails++; break; }
                }
                int top = sk.stream().mapToInt(BotSkills.Skill::tier).max().orElse(0);
                if (top > 0 && seen.getOrDefault(top, 0) < 300) { System.out.println("FAIL job " + job + " weapon " + wt + " rarely uses its tier-" + top + " skills " + seen); fails++; }
            }
        }
        if (!BotSkills.forJob(0, 130).isEmpty()) { System.out.println("FAIL beginners got skills"); fails++; }
        if (BotSkills.isPathTo(1211, 112) || !BotSkills.isPathTo(110, 112) || !BotSkills.isPathTo(100, 132) || BotSkills.isPathTo(112, 111)) { System.out.println("FAIL job path"); fails++; }
        System.out.println(fails == 0 ? "SKILLS OK (" + BotSkills.all().size() + " skills)" : "FAILURES: " + fails);
        if (fails > 0) System.exit(1);
    }
}
