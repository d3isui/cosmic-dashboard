package net.server.bots;

import java.util.*;

/**
 * Every job/weapon pair a bot can spawn with gets skills from its own advancement path that its weapon
 * can use, and the skill choice behaves. Lives in the bots package to reach its package-private API.
 */
public class SkillsTest {
    /** The XML of one skill from Skill.wz/<job>.img.xml, or null. */
    static String skillBlock(String skillWz, int id) {
        try {
            String job = String.valueOf(id / 10000);
            String xml = java.nio.file.Files.readString(java.nio.file.Path.of(skillWz, (job.length() < 3 ? "0".repeat(3 - job.length()) + job : job) + ".img.xml"));
            int a = xml.indexOf("\n    <imgdir name=\"" + id + "\">");
            if (a < 0) return null;
            int b = xml.indexOf("\n    </imgdir>", a);
            return xml.substring(a, b);
        } catch (java.io.IOException e) {
            return null;
        }
    }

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
        // every action a bot can send is one the v83 client knows
        for (int wt = 130; wt <= 149; wt++) {
            for (String a : V83Actions.basicActions(wt)) {
                if (V83Actions.id(a, wt) < 0) { System.out.println("FAIL weapon " + wt + " plain attack " + a + " has no v83 number"); fails++; }
            }
        }
        if (V83Actions.id("swingO1", 147) != 24 || V83Actions.id("swingO1", 130) != 5 || V83Actions.id("blast", 130) != 71) {
            System.out.println("FAIL action numbers (claw 24, sword 5, Blast 71)"); fails++;
        }
        for (BotSkills.Skill sk : BotSkills.all()) {
            for (String a : sk.actions()) {
                for (int wt = 130; wt <= 149; wt++) {
                    if (sk.fits(wt) && V83Actions.id(a, wt) < 0) { System.out.println("FAIL " + sk.id() + " action " + a + " has no v83 number"); fails++; break; }
                }
            }
            if (sk.kind() == BotSkills.Kind.MAGIC && sk.actions().length == 0) { System.out.println("FAIL spell " + sk.id() + " has no casting motion"); fails++; }
            if (sk.id() == 3101003 || sk.id() == 5111006) { System.out.println("FAIL " + sk.id() + " must not be used"); fails++; }
        }
        // against Skill.wz, when given: actions are the skill's own (or a wand cast for a spell that has none),
        // and a skill that uses the weapon's swing has no per-weapon afterimage list the client would check it against
        if (args.length > 0) {
            int checked = 0;
            for (BotSkills.Skill sk : BotSkills.all()) {
                String block = skillBlock(args[0], sk.id());
                if (block == null) { System.out.println("FAIL " + sk.id() + " not in Skill.wz"); fails++; continue; }
                java.util.List<String> wz = new java.util.ArrayList<>();
                int ai = block.indexOf("<imgdir name=\"action\">");
                if (ai >= 0) {
                    java.util.regex.Matcher m = java.util.regex.Pattern.compile("<string name=\"\\d+\" value=\"([^\"]+)\"/>")
                            .matcher(block.substring(ai, block.indexOf("</imgdir>", ai)));
                    while (m.find()) wz.add(m.group(1));
                }
                java.util.List<String> mine = java.util.List.of(sk.actions());
                boolean wandCast = wz.isEmpty() && mine.equals(java.util.List.of("wand1", "wand2"));
                if (!wandCast && !mine.equals(wz)) { System.out.println("FAIL " + sk.id() + " actions " + mine + " but Skill.wz has " + wz); fails++; }
                if (mine.isEmpty() && block.contains("<imgdir name=\"afterimage\">")) { System.out.println("FAIL " + sk.id() + " has afterimage lists; the weapon swing could crash clients"); fails++; }
                checked++;
            }
            System.out.println("checked " + checked + " skills against Skill.wz");
        }

        if (!BotSkills.forJob(0, 130).isEmpty()) { System.out.println("FAIL beginners got skills"); fails++; }
        if (BotSkills.isPathTo(1211, 112) || !BotSkills.isPathTo(110, 112) || !BotSkills.isPathTo(100, 132) || BotSkills.isPathTo(112, 111)) { System.out.println("FAIL job path"); fails++; }
        System.out.println(fails == 0 ? "SKILLS OK (" + BotSkills.all().size() + " skills)" : "FAILURES: " + fails);
        if (fails > 0) System.exit(1);
    }
}
