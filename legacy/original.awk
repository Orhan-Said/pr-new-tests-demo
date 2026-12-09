# The selector AWK program as shown on the portfolio page, unchanged.
# It uses the three-argument match(), which only GNU awk (gawk) supports.
/^\+\+\+ b\// { file = substr($0, 7) }
/^@@ / { match($0, /\+([0-9]+)/, m); line = m[1] - 1 }
/^\+[^+]/ { line++;
  if ($0 ~ /(test|test\.describe)(\.|\()/) print file ":" line
}
