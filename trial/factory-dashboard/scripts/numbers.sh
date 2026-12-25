#!/bin/sh
# Stand-in: prints the sample. Point the "Numbers command" option at your own.
exec cat "$(dirname "$0")/sample.json"
