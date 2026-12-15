# Reference trends for the macro pack

`world_gdp_index.csv` is a placeholder shape (see its header). The other three files are optional: put real series here and they are drawn
(and used by `node tools/runmod.js macro --fit`). Expected names: `world_growth.csv`, `world_inflation.csv`, `world_unemployment.csv`; each is `year,value`.

World Bank series for the world aggregate (code WLD) can be made from the Bank's CSV downloads with `tools/importseries.js`, for example

    node tools/importseries.js API_NY.GDP.MKTP.KD.ZG_DS2_en_csv_v2_*.csv WLD mods/macro/reference/world_growth.csv
    node tools/importseries.js API_NY.GDP.MKTP.KD_DS2_en_csv_v2_*.csv WLD mods/macro/reference/world_gdp_index.csv --rebase 1960

then set `"placeholder": false` for the GDP index in `mod.json`. Indicator codes: NY.GDP.MKTP.KD (GDP, constant US$), NY.GDP.MKTP.KD.ZG (growth), FP.CPI.TOTL.ZG (inflation), SL.UEM.TOTL.ZS (unemployment; the Bank's series for the world starts in 1991).
