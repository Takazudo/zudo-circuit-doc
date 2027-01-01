// Pure checks for integrating a frozen develop into main before a formal
// release and syncing develop back afterwards. Publishing itself stays with
// the release coordinator, which accepts only main (scripts/lib/release-core.mjs).

const SHA = /^[0-9a-f]{40}$/u;

/**
 * Facts: approvedSha (what the approval names), developHead, mainHead,
 * approvedOnDevelop (approvedSha is an ancestor of, or equal to, developHead),
 * mainInApproved (mainHead is an ancestor of approvedSha).
 */
export function checkIntegration({ approvedSha, developHead, mainHead, approvedOnDevelop, mainInApproved }) {
  const problems = [];
  const warnings = [];
  if (!SHA.test(String(approvedSha ?? ""))) problems.push(`approval must name a full 40-character SHA; got ${JSON.stringify(approvedSha)}`);
  else if (!developHead) problems.push("origin/develop does not exist; there is nothing to integrate");
  else if (developHead !== approvedSha) {
    problems.push(
      approvedOnDevelop
        ? `develop moved past the approved ${approvedSha} to ${developHead}; later commits would be released without approval`
        : `the approval names ${approvedSha}, which is not on develop (head ${developHead}); the approval is stale or for another branch`,
    );
  }
  if (problems.length === 0 && !mainInApproved) {
    warnings.push(`main (${mainHead}) has commits that develop lacks; the merge commit is a new tree and needs its own push CI before release`);
  }
  return {
    ok: problems.length === 0,
    problems,
    warnings,
    steps: problems.length === 0
      ? [`open a pull request from ${approvedSha} (develop) to main and merge it with a regular merge commit (no squash, no rebase)`, "use the merge commit on main as the release tree"]
      : [],
  };
}

/**
 * Facts: mainSha (released main commit), integratedSha (the frozen develop
 * commit merged into it), approval { sha }, ci { ok, problems }, publications
 * [{ package, version, missing }] from `release.mjs status`, developHead,
 * developInMain (developHead is an ancestor of mainSha).
 */
export function planDevelopSync({ mainSha, integratedSha, approval, ci, publications, developHead, developInMain }) {
  const problems = [];
  if (!SHA.test(String(mainSha ?? ""))) problems.push("mainSha must be a full 40-character SHA");
  if (!approval || approval.sha !== integratedSha) {
    problems.push(`the approval (${approval?.sha ?? "none"}) does not name the integrated commit ${integratedSha}`);
  }
  if (!ci?.ok) problems.push(`CI on ${mainSha} is not green: ${(ci?.problems ?? ["no CI evidence"]).join("; ")}`);
  if (!Array.isArray(publications) || publications.length === 0) problems.push("no publication evidence");
  for (const publication of publications ?? []) {
    if (!Array.isArray(publication.missing)) problems.push(`${publication.package} ${publication.version}: publication state is uncertain`);
    else if (publication.missing.length > 0) problems.push(`${publication.package} ${publication.version}: missing ${publication.missing.join(", ")}`);
  }
  if (developHead !== integratedSha) problems.push(`develop moved to ${developHead} after the frozen ${integratedSha}; those commits were not released`);
  else if (!developInMain) problems.push(`develop ${developHead} is not contained in ${mainSha}; a sync would not be a fast-forward`);
  return {
    ok: problems.length === 0,
    problems,
    steps: problems.length === 0 ? [`git push origin ${mainSha}:refs/heads/develop  (fast-forward only; never force)`] : [],
  };
}
