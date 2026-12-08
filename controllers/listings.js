const Listing = require('../models/listing');
const Review = require('../models/review.js');
const ExpressError = require('../utils/ExpressError.js');
const {
    buildListingFilter,
    generateSearchSuggestions,
    interpretNaturalLanguageSearch
} = require('../utils/listingSearch.js');

const DEFAULT_IMAGE_URL = "https://images.unsplash.com/photo-1501785888041-af3ef285b470";

function getSearchQuery(req) {
    const rawQuery = req.query.q;
    if (rawQuery !== undefined && typeof rawQuery !== 'string') {
        throw new ExpressError(400, 'Search query must be a single text value.');
    }

    const searchQuery = rawQuery?.trim() || '';
    if (searchQuery.length > 200) {
        throw new ExpressError(400, 'Search query must be 200 characters or fewer.');
    }

    return searchQuery;
}

module.exports.index = async (req, res) => {
    let filter = {};
    let searchMode = '';
    const searchQuery = getSearchQuery(req);
    if (searchQuery) {
        const interpretation = await interpretNaturalLanguageSearch(searchQuery);
        filter = buildListingFilter(interpretation);
        searchMode = 'AI-powered search';
        const ratingFilter = {};
        if (interpretation.minRating !== null) ratingFilter.$gte = interpretation.minRating;
        if (interpretation.maxRating !== null) ratingFilter.$lte = interpretation.maxRating;
        if (Object.keys(ratingFilter).length) {
            const allListings = await Listing.aggregate([
                { $match: filter },
                {
                    $lookup: {
                        from: Review.collection.name,
                        localField: 'reviews',
                        foreignField: '_id',
                        as: '_searchReviews'
                    }
                },
                { $addFields: { averageRating: { $avg: '$_searchReviews.rating' } } },
                { $match: { averageRating: ratingFilter } },
                { $project: { _searchReviews: 0, averageRating: 0 } }
            ]);
            return res.render("listings/index.ejs", { allListings, searchQuery, searchMode });
        }
    }

    const allListings = await Listing.find(filter);
    res.render("listings/index.ejs", { allListings, searchQuery, searchMode });
}

module.exports.searchSuggestions = async (req, res) => {
    const searchQuery = getSearchQuery(req);
    if (searchQuery.length < 2) {
        return res.json({ suggestions: [] });
    }

    try {
        const suggestions = await generateSearchSuggestions(searchQuery);
        return res.json({ suggestions });
    } catch (error) {
        if (!(error instanceof ExpressError)) {
            throw error;
        }
        return res.status(error.statusCode).json({ error: error.message });
    }
}

module.exports.renderNewform = (req, res) => {
    res.render('listings/new.ejs');
}

module.exports.showListing = async (req, res) => {
    let { id } = req.params;
    const listing = await Listing.findById(id).populate({ path: "reviews", populate: { path: "author" } }).populate("owner");
    if (!listing) {
        req.flash('error', 'Cannot find that listing!');
        return res.redirect('/listings');
    }
    res.render('listings/show.ejs', { listing });
}

module.exports.createListing = async (req, res) => {
    let url = req.file.path;
    let filename = req.file.filename;
    const newListing = new Listing(req.body.listing);
    newListing.owner = req.user._id;
    newListing.image = { url, filename };
    await newListing.save();
    req.flash('success', 'Successfully created a new listing!');
    res.redirect('/listings');
}

module.exports.renderEditform = async (req, res) => {
    let { id } = req.params;
    const listing = await Listing.findById(id);
    if (!listing) {
        req.flash('error', 'Cannot find that listing!');
        return res.redirect('/listings');
    }
    let originalImageUrl = listing.image.url;
   originalImageUrl = originalImageUrl.replace("/upload", "/upload/w_250");
    res.render('listings/edit.ejs', { listing, originalImageUrl });
}

module.exports.updateListing = async (req, res) => {
   
    let { id } = req.params;
    // Avoid overwriting an existing image with an empty string when the user leaves the image URL blank.
    if (req.body.listing.image && !req.body.listing.image.url) {
        delete req.body.listing.image;
    }
   let listing = await Listing.findByIdAndUpdate(id, req.body.listing);
   if (typeof req.file !== "undefined") {
      let url = req.file.path;
    let filename = req.file.filename;
    listing.image = { url, filename };
    await listing.save();
   }
    req.flash('success', 'Successfully updated the listing!');
    res.redirect(`/listings/${id}`);
}

module.exports.destroyListing = async (req, res) => {
    let { id } = req.params;
    await Listing.findByIdAndDelete(id);
    req.flash('success', 'Successfully deleted the listing!');
    res.redirect('/listings');
}