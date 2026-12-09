# The same program with only the hunk-header line rewritten for POSIX awk
# (mawk, BSD awk). Everything else is kept, so its other behaviour can be
# compared with scripts/new-tests.mjs. Not used by the workflow.
/^\+\+\+ b\// { file = substr($0, 7) }
/^@@ / { s = $0; sub(/^@@ -[0-9,]+ \+/, "", s); sub(/[^0-9].*$/, "", s); line = s - 1 }
/^\+[^+]/ { line++;
  if ($0 ~ /(test|test\.describe)(\.|\()/) print file ":" line
}
